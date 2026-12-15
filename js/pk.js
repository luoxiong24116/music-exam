/* =============================================================================
   PK · 好友对战（学生端）v3 · 回合制实时对战
   依赖：cloud.js / petdata.js / student.html 提供的全局函数与状态
   规则：
   - 匹配：双方总正确率（correct_total/total_answered）相差 ≤10% 才能约战/应战
   - 门槛：自由练习交卷满 2 轮 → 解锁 1 次 PK；发起对战时消耗 1 点额度
   - 对战：双方 100 血；答对→对方 -10，答错→自己 -10；血量归零即结束
   - 回合：严格交替（挑战者 a 先手）；轮到自己才出题，答完切给对方
   - 同步：5 秒轮询对局状态；长时间未动判超时逃跑
   - 奖励：胜 +10 经验 / 败 +3 / 平 +5（由服务端 challenge_turn 结算时发放）
   - 准入门槛：双方累计作答均满 500 题才能发起/应战（与准确率解锁口径一致）
   ========================================================================== */
window.PK_MIN_TOTAL = 500;         /* 开启 PK 的累计答题门槛 */
window.PK = (function () {
  var PK_MIN_TOTAL = window.PK_MIN_TOTAL || 500;
  var pollTimer = null;
  var watchingCid = '';      /* 当前对局 */
  var mySide = 'a';          /* 我在对局中的方位 */
  var myLastAnswer = 0;      /* 我方最后一次行动时间（本地） */
  var curQid = '';           /* 当前展示的题目 qid */
  var awaiting = false;      /* 是否在等待对方 */
  var settledShown = false;
  var usedQids = {};         /* 本局已答过的 qid（避免重复出题） */

  function me() { return window.ME || { sid: '', name: '', cls: '' }; }
  function byId(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmtT(ts) { try { var d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2); } catch (e) { return ''; } }
  function inverse(r) { return r === 'win' ? 'lose' : r === 'lose' ? 'win' : 'draw'; }

  /* ---------- 正确率 ---------- */
  /* 总正确率：累计答对 / 累计答题；无答题记录返回 null */
  function accRate(p) {
    if (!p) return null;
    var t = Number(p.total_answered) || 0, c = Number(p.correct_total) || 0;
    if (t <= 0) return null;
    return Math.round(c / t * 100);
  }
  /* 双方正确率是否满足 ±10% 匹配 */
  function rateMatched(myRate, oppRate) {
    if (myRate == null || oppRate == null) return true;  /* 无数据不限制 */
    return Math.abs(myRate - oppRate) <= 10;
  }
  /* 累计作答是否满 500 题（PK 准入门槛） */
  function totalDone(p) { return (Number(p && p.total_answered) || 0) >= PK_MIN_TOTAL; }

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
  /* 按 qid 取单个 unit（用于回合制逐题渲染） */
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
      DB.petsByClass(me().cls, 500),
      DB.pet(me().sid)
    ]).then(function (r) {
      var students = r[0] || [], inbox = r[1] || [], active = r[2] || [], pets = r[3] || [], myPet = r[4];
      var myRate = accRate(myPet);
      var myQuota = myPet ? (myPet.pk_quota || 0) : 0;
      var myRounds = myPet ? (myPet.practice_rounds || 0) : 0;
      var myTotal = myPet ? (Number(myPet.total_answered) || 0) : 0;
      var gateOk = totalDone(myPet);                /* 累计答题满 500 才能 PK */
      var nextQuotaAt = myRounds % 2 === 0 ? 2 : 1;  /* 距下一次解锁还差几轮 */

      var invites = inbox.filter(function (c) { return c.status === 'invited'; });
      var playing = inbox.filter(function (c) { return c.status === 'playing'; })
        .concat(active.filter(function (c) { return c.status === 'playing'; }));
      var done = inbox.filter(function (c) { return c.status === 'finished'; })
        .concat(active.filter(function (c) { return c.status === 'finished'; }));

      /* 建立 sid -> pet 的正确率 / 答题数映射 */
      var rateMap = {}, totalMap = {};
      pets.forEach(function (p) {
        if (p && p.sid) { rateMap[p.sid] = accRate(p); totalMap[p.sid] = Number(p.total_answered) || 0; }
      });

      var html = '';
      /* 我的 PK 状态卡片 */
      html += '<div class="pk-status">'
        + '<div class="row"><span>累计答题</span><b>' + myTotal + ' / ' + PK_MIN_TOTAL + ' 题' + (gateOk ? ' ✅' : ' 🔒') + '</b></div>'
        + '<div class="row"><span>我的总正确率</span><b>' + (myRate == null ? '暂无记录' : myRate + '%') + '</b></div>'
        + '<div class="row"><span>可发起 PK 次数</span><b>' + myQuota + '</b></div>'
        + '<div class="row"><span>自由练习轮数</span><b>' + myRounds + ' 轮</b></div>'
        + (gateOk ? ''
          : '<p class="pk-gate">🔒 累计答满 ' + PK_MIN_TOTAL + ' 题才能开启 PK，还差 <b>' + (PK_MIN_TOTAL - myTotal) + '</b> 题。继续练习吧！</p>')
        + '<p class="muted">规则：累计答题满 ' + PK_MIN_TOTAL + ' 题；正确率相差 ≤10% 可对战；每完成 2 轮自由练习解锁 1 次 PK'
        + (myQuota < 1 ? '（再练 ' + nextQuotaAt + ' 轮即可解锁）' : '') + '。</p>'
        + '</div>';

      html += '<div class="sec-t">📥 收到的挑战（' + invites.length + '）</div>';
      html += invites.length ? invites.map(function (c) {
        var matched = rateMatched(myRate, rateMap[c.challenger_sid]);
        var oppOk = totalDone({ total_answered: totalMap[c.challenger_sid] });
        var canAccept = gateOk && oppOk && matched;
        var why = !gateOk ? '答题未满' + PK_MIN_TOTAL : (!oppOk ? '对方答题未满' + PK_MIN_TOTAL : (!matched ? '正确率差距>10%' : ''));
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
        var or = rateMap[s.sid];
        var matched = rateMatched(myRate, or);
        var oppOk = totalDone({ total_answered: totalMap[s.sid] });
        var canInvite = gateOk && oppOk && matched && myQuota >= 1;
        var why = !gateOk ? '答题未满' + PK_MIN_TOTAL : (!oppOk ? '对方答题未满' + PK_MIN_TOTAL
          : (!matched ? '差距>10%' : (myQuota < 1 ? '无PK次数' : '')));
        var ot = totalMap[s.sid] || 0;
        return '<div class="item"><div class="tt"><b>' + esc(s.name) + '</b>'
          + '<span>' + esc(s.cls) + ' · 答题 ' + ot + ' · 正确率 ' + (or == null ? '—' : or + '%')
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
    return '对战中 · 血 ' + (c.hp_a || 0) + ':' + (c.hp_b || 0);
  }

  /* ---------- 发起 / 应战 / 拒绝 ---------- */
  function invite(opSid, opName) {
    if (!DB.ok()) { Pet.toast('PK 需要联网'); return; }
    DB.pet(me().sid).then(function (mp) {
      if (!totalDone(mp)) {
        var mine = (Number(mp && mp.total_answered) || 0);
        Pet.toast('累计答满 ' + PK_MIN_TOTAL + ' 题才能开启 PK，你还差 ' + (PK_MIN_TOTAL - mine) + ' 题');
        return;
      }
      var myQuota = mp ? (mp.pk_quota || 0) : 0;
      if (myQuota < 1) { Pet.toast('PK 次数不足，先完成 2 轮自由练习解锁吧'); return; }
      Promise.all([DB.pet(opSid)]).then(function (r) {
        var op = r[0];
        if (!totalDone(op)) {
          Pet.toast('对方累计答题未满 ' + PK_MIN_TOTAL + ' 题，暂不能对战');
          return;
        }
        var myRate = accRate(mp), oppRate = accRate(op);
        if (!rateMatched(myRate, oppRate)) {
          Pet.toast('双方正确率相差超过 10%，暂不能对战');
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
    });
  }
  function accept(cid) {
    if (!DB.ok()) { Pet.toast('PK 需要联网'); return; }
    Promise.all([DB.challenge(cid), DB.pet(me().sid)]).then(function (r) {
      var c = r[0], mp = r[1];
      if (!c) { Pet.toast('挑战不存在'); return; }
      if (!totalDone(mp)) {
        var mine = (Number(mp && mp.total_answered) || 0);
        Pet.toast('累计答满 ' + PK_MIN_TOTAL + ' 题才能应战，你还差 ' + (PK_MIN_TOTAL - mine) + ' 题');
        return;
      }
      DB.pet(c.challenger_sid).then(function (op) {
        if (!totalDone(op)) {
          Pet.toast('对方累计答题未满 ' + PK_MIN_TOTAL + ' 题，不能应战');
          return;
        }
        if (!rateMatched(accRate(mp), accRate(op))) {
          Pet.toast('双方正确率相差超过 10%，不能应战');
          return;
        }
        var mine = buildQids();
        DB.acceptChallenge(cid, mine).then(function (ok) {
          Pet.toast(ok ? '已应战，进入对战！' : '应战失败，请重试');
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
      curQid = '';
      usedQids = {};
      var isA = side === 'a';
      var oppName = isA ? c.opponent_name : c.challenger_name;
      var myName = isA ? c.challenger_name : c.opponent_name;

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
    });
  }

  /* ---------- 战斗场景渲染 ---------- */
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

    /* 回合提示 */
    var myTurn = c.turn === side;
    var turnEl = byId('btlTurn');
    var msgEl = byId('btlMsg');
    if (c.settled) {
      turnEl.className = 'battle-turn';
      turnEl.innerHTML = '<span class="turn-pill">对战已结束</span>';
      if (msgEl) msgEl.innerHTML = '对战已结束，正在结算…';
    } else if (myTurn) {
      turnEl.className = 'battle-turn mine';
      turnEl.innerHTML = '<span class="turn-pill">⚔️ 轮到你出招</span>';
      if (msgEl) msgEl.innerHTML = '轮到你了！从下方选择你的招式作答，答对重创对手，答错自己受伤。';
    } else {
      turnEl.className = 'battle-turn';
      turnEl.innerHTML = '<span class="turn-pill waiting">⏳ 对方思考中…</span>';
      if (msgEl) msgEl.innerHTML = '<span class="muted">对方正在选择招式，请稍候…</span>';
    }

    /* 宠物动画：轮到谁谁 ready，否则待机 */
    var mePet = byId('btlMePet'), oppPet = byId('btlOppPet');
    if (mePet) mePet.className = 'battle-pet me' + (myTurn && !c.settled ? ' ready' : '');
    if (oppPet) oppPet.className = 'battle-pet opp' + (!myTurn && !c.settled ? ' ready' : '');

    /* 题目区：轮到我才渲染题目 */
    renderMyQuestion(c, side, myTurn);
  }

  /* 渲染我的题目（轮到己方时）：题目 + 洛克王国式技能栏 */
  function renderMyQuestion(c, side, myTurn) {
    var qBox = byId('btlQuestion');
    if (!qBox) return;
    if (c.settled) { qBox.innerHTML = ''; return; }
    if (!myTurn) {
      qBox.innerHTML = '<div class="battle-hint">⏳ 等待对方出招…</div>';
      return;
    }
    /* 抽一道未用过的题 */
    var isA = side === 'a';
    var myQs = isA ? (c.qs_a || []) : (c.qs_b || []);
    var qid = null;
    for (var i = 0; i < myQs.length; i++) {
      if (!usedQids[myQs[i]]) { qid = myQs[i]; break; }
    }
    if (!qid && myQs.length) { usedQids = {}; qid = myQs[0]; }  /* 池内用完则重置 */
    if (!qid) { qBox.innerHTML = '<div class="battle-hint">题目准备中…</div>'; return; }
    usedQids[qid] = 1;
    curQid = qid;
    var u = unitByQid(qid);
    if (!u) { qBox.innerHTML = '<div class="battle-hint">题目加载失败，请稍后…</div>'; return; }

    var q = u.q;
    /* 洛克王国式技能栏：每个选项 = 一个技能按钮 */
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
      + '<div class="sq-h">' + esc(tn) + ' · 请选择你的招式</div>'
      + '<div class="qtext">' + esc(q.q) + '</div>'
      + scoreHtml
      + '<div class="skillbar' + (hasImg ? '' : (q.op && q.op.length === 2 ? ' one' : '')) + '">' + skillHtml + '</div>'
      + '<div id="btlExp"></div>'
      + '</div></div>';

    /* 绑定技能点击 */
    Array.prototype.forEach.call(qBox.querySelectorAll('.battle-skill'), function (btn) {
      btn.onclick = function () {
        var i = parseInt(btn.getAttribute('data-i'), 10);
        answer(qid, u, q, i);
      };
    });
  }

  /* 答题：判定对错 → 上报服务端 */
  function answer(qid, u, q, pick) {
    var ok = (pick === q.an);
    /* 本地即时反馈 */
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
          + (ok ? '✓ 招式命中！对方 -10 血' : '✗ 招式落空，自己 -10 血')
          + '　正确答案：' + esc(right) + (q.ex ? '<br>' + esc(q.ex) : '') + '</div>';
      }
    }
    /* 战斗动画 */
    fx(ok);
    if (ok) attackOpp(); else hurtSelf();

    /* 上报服务端 */
    DB.challengeTurn(watchingCid, mySide, ok, qid).then(function (c) {
      if (!c) { Pet.toast('提交失败，请重试'); return; }
      paintBattle(c, mySide);
      if (c.settled) { stopPoll(); showResult(c, mySide); }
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
    var p = byId('btlMePet'); if (p) { p.className = 'battle-pet me attack'; setTimeout(function () { p.className = 'battle-pet me'; }, 500); }
    var o = byId('btlOppPet'); if (o) { o.className = 'battle-pet opp hurt'; setTimeout(function () { o.className = 'battle-pet opp'; }, 500); }
  }
  function hurtSelf() {
    var p = byId('btlMePet'); if (p) { p.className = 'battle-pet me hurt'; setTimeout(function () { p.className = 'battle-pet me'; }, 500); }
  }

  /* ---------- 轮询对手状态 ---------- */
  var lastActionAt = 0;      /* 服务端 last_action_at 时间戳（权威），本地缓存用于超时判断 */
  var PK_TIMEOUT_MS = 8 * 60 * 1000;   /* 超时阈值：8 分钟无动作 */

  function startPoll() {
    stopPoll();
    pollTimer = setInterval(function () {
      if (!watchingCid || !DB.ok()) return;
      DB.challenge(watchingCid).then(function (c) {
        if (!c) return;
        if (c.settled) { stopPoll(); showResult(c, mySide); return; }

        /* 记录服务端最后行动时间（每次读到都更新本地缓存） */
        if (c.last_action_at) {
          try { lastActionAt = new Date(c.last_action_at).getTime(); } catch (e) {}
        }

        /* 先重绘界面 */
        paintBattle(c, mySide);

        /* 超时检测：仅当「轮到对方」且服务端最后行动时间距今超过阈值时，
           才调用一次服务端超时结算；平时绝不调用，避免误判。 */
        var myTurn = c.turn === mySide;
        if (!myTurn && lastActionAt && (Date.now() - lastActionAt) >= PK_TIMEOUT_MS) {
          DB.challengeTimeout(watchingCid).then(function (cc) {
            if (cc && cc.settled) { stopPoll(); showResult(cc, mySide); }
          }).catch(function () {});
        }
      }).catch(function () {});
    }, 5000);
  }
  function stopPoll() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; lastActionAt = 0; } }

  /* ---------- 结算 ---------- */
  function showResult(c, side) {
    if (settledShown) return;
    settledShown = true;
    var isA = side === 'a';
    var mine = isA ? c.result : inverse(c.result);
    var myHp = isA ? c.hp_a : c.hp_b;
    var oppHp = isA ? c.hp_b : c.hp_a;

    if (byId('rsTitle')) byId('rsTitle').textContent = mine === 'win' ? '🎉 PK 胜利！' : (mine === 'lose' ? 'PK 结束 · 惜败' : 'PK 结束 · 平局');
    if (byId('rsSub')) byId('rsSub').textContent = '你剩余血量 ' + (myHp || 0) + '，对手 ' + (oppHp || 0)
      + '　你答对 ' + (isA ? c.correct_a : c.correct_b) + ' 题，对手答对 ' + (isA ? c.correct_b : c.correct_a) + ' 题';
    if (byId('rsPetGain')) byId('rsPetGain').textContent = '🐾 本次获得 +' + pkReward(mine) + ' 经验';
    if (byId('rsOk')) byId('rsOk').textContent = (isA ? c.correct_a : c.correct_b) + ' 题';
    if (byId('rsRate')) byId('rsRate').textContent = '—';
    if (byId('rsScore')) byId('rsScore').textContent = (isA ? c.hp_a : c.hp_b) + ' 血';
    if (byId('rsUsed')) byId('rsUsed').textContent = '对战';
    if (byId('rsWeak')) byId('rsWeak').innerHTML = '<span class="badge g">对战完成，继续加油！</span>';

    /* 刷新宠物快照 */
    if (DB.ok() && window.Pet) {
      DB.pet(me().sid).then(function (p) {
        if (p && window.Pet.get) {
          var st = window.Pet.get();
          if (st) { ['exp','coins','affection','stage','correct_total','pk_win','pk_lose','pk_draw','pk_streak','badges'].forEach(function (k) { if (p[k] !== undefined) st[k] = p[k]; }); }
        }
        Pet.refresh();
        Pet.evalBadges();
      });
    }
    show('result');
  }
  function pkReward(r) { return r === 'win' ? 10 : r === 'lose' ? 3 : 5; }

  return {
    lobby: lobby, invite: invite, accept: accept, reject: reject, enter: enter,
    stopPoll: stopPoll, startPoll: startPoll
  };
})();
