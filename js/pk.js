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

  function me() { return window.ME || { sid: '', name: '', cls: '' }; }
  function byId(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmtT(ts) { try { var d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2); } catch (e) { return ''; } }
  function inverse(r) { return r === 'win' ? 'lose' : r === 'lose' ? 'win' : 'draw'; }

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

    /* 宠物动画：抢答模式双方都处于待命 */
    var mePet = byId('btlMePet'), oppPet = byId('btlOppPet');
    if (mePet) mePet.className = 'battle-pet me' + (c.settled ? '' : ' ready');
    if (oppPet) oppPet.className = 'battle-pet opp' + (c.settled ? '' : ' ready');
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
    if (ok) attackOpp(); else hurtSelf();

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
    var p = byId('btlMePet'); if (p) { p.className = 'battle-pet me attack'; }
    var o = byId('btlOppPet'); if (o) { o.className = 'battle-pet opp hurt'; }
    setTimeout(function () {
      var p2 = byId('btlMePet'); if (p2) p2.className = 'battle-pet me ready';
      var o2 = byId('btlOppPet'); if (o2) o2.className = 'battle-pet opp ready';
    }, 600);
  }
  function hurtSelf() {
    var p = byId('btlMePet'); if (p) p.className = 'battle-pet me hurt';
    setTimeout(function () {
      var p2 = byId('btlMePet'); if (p2) p2.className = 'battle-pet me ready';
    }, 600);
  }

  /* ---------- 轮询对手状态 ---------- */
  function startPoll() {
    stopPoll();
    pollTimer = setInterval(function () {
      if (!watchingCid || !DB.ok()) return;
      DB.challenge(watchingCid).then(function (c) {
        if (!c) return;
        if (c.settled) { battleState = c; stopPoll(); showResult(c, mySide); return; }
        battleState = c;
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
    stopPoll: stopPoll, startPoll: startPoll
  };
})();
