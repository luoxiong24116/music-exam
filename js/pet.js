/* =============================================================================
   Pet · 宠物成长陪伴（学生端）v2
   依赖：cloud.js(DB) / petdata.js(常量)
   10级前快后慢满级1500；经验≈答对题数；积分可消费；摸头每日最多+5亲密度。
   桌面角色为活起来的 3D 模型（pet3d.js）；即时动画在答题当下触发；经验/积分交卷时批量落库。
   ========================================================================== */
var Pet = (function () {
  /* 渲染器：3D 立体宠物（Pet3D） */
  var R = (typeof Pet3D !== 'undefined' ? Pet3D : null);
  var SNAP_PREFIX = 'mzzk_pet_';     /* + sid -> 本地权威快照（离线展示） */
  var QUEUE_PREFIX = 'mzzk_petq_';   /* + sid -> 待补传事件队列 */
  var state = null;
  var sid = '';
  var animTimer = null;
  var idleTimer = null;
  var bubbleTimer = null;
  var combo = 0;                      /* 当前连击数 */
  var patTodayCount = 0;              /* 本次会话摸头彩蛋计数 */
  var lastPatAt = 0;

  /* ---------- 本地存储 ---------- */
  function snapKey() { return SNAP_PREFIX + sid; }
  function queueKey() { return QUEUE_PREFIX + sid; }
  function blank() {
    return {
      v: PET_DATA_VERSION, sid: sid, name: '', cls: '', species: '', exp: 0, coins: 0, stage: 0,
      correct_total: 0, total_answered: 0, practice_rounds: 0, pk_quota: 0,
      affection: 0, aff_date: '', daily_count: 0, daily_date: '', milestones: [],
      pat_date: '', pat_count: 0,
      checkin_days: 0, checkin_total: 0, last_checkin: '',
      pk_win: 0, pk_lose: 0, pk_draw: 0, pk_streak: 0,
      badges: []
    };
  }
  function loadLocal() {
    try {
      var o = JSON.parse(localStorage.getItem(snapKey()) || 'null');
      if (!o || o.v !== PET_DATA_VERSION) return blank();  /* 版本不符 -> 清零重养 */
      return normalize(o);
    } catch (e) { return blank(); }
  }
  function saveLocal(o) {
    try { o.v = PET_DATA_VERSION; localStorage.setItem(snapKey(), JSON.stringify(o)); } catch (e) {}
  }
  function normalize(o) {
    var b = blank();
    Object.keys(b).forEach(function (k) { if (o[k] !== undefined) b[k] = o[k]; });
    b.exp = Math.max(0, +b.exp || 0);
    b.coins = Math.max(0, +b.coins || 0);
    b.affection = Math.max(0, Math.min(PET_MAX_AFFECTION, +b.affection || 0));
    /* 亲密度按日清零：每天 0 点重新累计（每日上限 100） */
    var affToday = localDate();
    if (b.aff_date !== affToday) { b.affection = 0; b.aff_date = affToday; }
    b.stage = stageFor(b.exp);
    if (!Array.isArray(b.badges)) b.badges = [];
    if (!Array.isArray(b.milestones)) b.milestones = [];
    b.pat_count = Math.max(0, +b.pat_count || 0);
    b.pat_date = b.pat_date || '';
    return b;
  }
  function queueGet() {
    try { var a = JSON.parse(localStorage.getItem(queueKey()) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function queueSet(q) {
    try { localStorage.setItem(queueKey(), JSON.stringify(q.slice(-500))); } catch (e) {}
  }
  function queuePush(ev) {
    var q = queueGet();
    q.push(ev);
    queueSet(q);
  }

  /* ---------- 登录：拉取权威快照，必要时强制选宠 ---------- */
  function afterLogin(s, name, cls, cb) {
    sid = s;
    state = loadLocal();
    state.name = name || state.name;
    state.cls = cls || state.cls;
    saveLocal(state);
    flush(function () {
      if (!DB.ok()) { if (cb) cb(state); return; }
      DB.pet(sid).then(function (remote) {
        if (!remote) {
          DB.ensurePet({ sid: sid, name: name, cls: cls }).then(function () {
            DB.pet(sid).then(function (r2) { if (r2) { state = normalize(r2); saveLocal(state); } if (cb) cb(state); });
          });
          return;
        }
        var staleAff = (remote.aff_date || '') !== localDate();
        state = normalize(remote);
        saveLocal(state);
        if (staleAff) {
          /* 把「今日亲密度已清零」同步到云端（纯展示字段，直接更新） */
          DB.setMilestones(sid, state.milestones, 0, state.daily_count, state.daily_date, state.aff_date).catch(function () {});
        }
        if (cb) cb(state);
      }).catch(function () { if (cb) cb(state); });
    });
  }
  function choose(species, cb) {
    if (!PET_SPECIES.some(function (x) { return x.id === species; })) return;
    state = state || blank();
    state.species = species;
    saveLocal(state);
    if (DB.ok()) {
      DB.ensurePet({ sid: sid, name: state.name, cls: state.cls, species: species }).then(function () {
        DB.chooseSpecies(sid, species).then(function () { if (cb) cb(state); });
      });
    } else {
      queuePush({ txid: 'species_' + sid + '_' + Date.now(), kind: 'species', species: species, ts: Date.now() });
      if (cb) cb(state);
    }
    bubble(petLine('login'));
  }

  /* ---------- 离线补传 ---------- */
  function flush(cb) {
    var q = queueGet();
    if (!q.length || !DB.ok()) { if (cb) cb(0); return; }
    var i = 0, done = 0;
    function next() {
      if (i >= q.length) {
        queueSet([]);
        DB.pet(sid).then(function (r) { if (r) { state = normalize(r); saveLocal(state); } refresh(); if (cb) cb(done); });
        return;
      }
      var ev = q[i++];
      var p;
      if (ev.kind === 'species') p = DB.chooseSpecies(sid, ev.species);
      else if (ev.kind === 'checkin') p = DB.setCheckin(sid, ev.days, ev.total, ev.today, ev.dExp, ev.txid);
      else p = DB.applyRewards({
        txid: ev.txid, sid: sid, dExp: ev.exp || 0, dCoins: ev.coins || 0,
        kind: ev.kind || 'quiz', correct: ev.correct || 0, dAff: ev.aff || 0,
        dTotal: ev.total || 0
      });
      Promise.resolve(p).then(function () { done++; next(); }).catch(function () { next(); });
    }
    next();
  }

  /* ---------- 奖励：即时动画 + 累积（不落库） ---------- */
  function onAnswer(dExp, dCoins) {
    if (!state) return;
    combo++;
    happy();
    floatText('+' + dExp + '✨');
    /* 场景化台词：连击优先，否则普通答对 */
    if (combo === 3 || combo === 5 || combo === 10) {
      showCombo(combo);
      bubble(petLine('combo' + combo));
    } else if (combo > 10 && combo % 10 === 0) {
      showCombo(combo);
      bubble(petLine('combo10'));
    } else {
      bubble(petLine('ok'));
    }
  }
  function onWrong() {
    combo = 0;
    if (state) { bubble(petLine('wrong')); nod(); }
  }
  /* 交卷时批量提交会话收益 */
  function commitSession(o) {
    if (!state || !o) return null;
    var dExp = o.dExp || 0, dCoins = o.dCoins || 0, correct = o.correct || 0, dAff = o.dAff || 0, dTotal = o.total || 0;
    var today = localDate();
    if (state.aff_date !== today) { state.affection = 0; state.aff_date = today; }
    var oldLv = stageFor(state.exp);
    state.exp += dExp;
    state.coins += dCoins;
    state.affection = Math.min(PET_MAX_AFFECTION, state.affection + dAff);
    state.correct_total += correct;
    state.total_answered = (state.total_answered || 0) + dTotal;
    state.stage = stageFor(state.exp);
    /* 里程碑检测（基于累计答对数） */
    var freshMile = [];
    PET_MILESTONES.forEach(function (m) {
      if (state.correct_total >= m && state.milestones.indexOf(m) < 0) { state.milestones.push(m); freshMile.push(m); }
    });
    /* 每日目标：仅当今日计数从阈值以下跨过阈值时发一次奖（不依赖额外持久化字段） */
    if (state.daily_date !== today) { state.daily_date = today; state.daily_count = 0; }
    var dailyBefore = state.daily_count;
    state.daily_count += correct;
    var dailyDone = false;
    if (dailyBefore < PET_DAILY_GOAL && state.daily_count >= PET_DAILY_GOAL) {
      state.coins += PET_DAILY_BONUS;
      dCoins += PET_DAILY_BONUS;
      dailyDone = true;
    }
    saveLocal(state);
    refresh();
    if (state.stage > oldLv) levelUp(state.stage);
    freshMile.forEach(function (m) { toastPet('🏅 里程碑：累计答对 ' + m + ' 题！'); });
    if (dailyDone) bubble(petLine('daily'));
    var ev = { txid: o.txid, kind: o.kind || 'quiz', exp: dExp, coins: dCoins, correct: correct, aff: dAff, total: dTotal, ts: Date.now() };
    if (DB.ok()) {
      DB.applyRewards({
        txid: ev.txid, sid: sid, dExp: dExp, dCoins: dCoins, kind: ev.kind || 'quiz', correct: correct, dAff: dAff, dTotal: dTotal
      }).then(function (r) {
        if (r) { state = normalize(r); saveLocal(state); refresh(); }
        evalBadges(); flushBadges();
      }).catch(function () { queuePush(ev); });
    } else {
      queuePush(ev);
    }
    return { exp: dExp, coins: dCoins, correct: correct };
  }
  function apply(o) { return commitSession(o); }

  /* ---------- 商店：食物改加亲密度 ---------- */
  function buy(foodId) {
    var f = PET_FOODS.filter(function (x) { return x.id === foodId; })[0];
    if (!f || !state) return false;
    var today = localDate();
    if (state.aff_date !== today) { state.affection = 0; state.aff_date = today; saveLocal(state); }
    if (state.coins < f.price) { toastPet('积分不够，再答对几题吧～'); return false; }
    if (state.affection >= PET_MAX_AFFECTION) { toastPet('今天的亲密度已满 100 啦，明天再来喂我吧～'); return false; }
    var before = affectionAct(state.affection);
    state.coins -= f.price;
    state.affection = Math.min(PET_MAX_AFFECTION, state.affection + f.affection);
    saveLocal(state); refresh();
    var after = affectionAct(state.affection);
    happy(); bubble(petLine('eat'));
    if (after > before) {
      var act = PET_AFFECTION_ACTS[after];
      toastPet('💞 解锁新互动：' + act.name + ' ' + act.emoji);
      doAct(act.name);
    }
    var txid = 'buy_' + sid + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    var ev = { txid: txid, kind: 'shop', exp: 0, coins: -f.price, aff: f.affection, correct: 0, ts: Date.now() };
    if (DB.ok()) {
      DB.applyRewards({ txid: txid, sid: sid, dExp: 0, dCoins: -f.price, kind: 'shop', correct: 0, dAff: f.affection })
        .then(function (r) { if (r) { state = normalize(r); saveLocal(state); refresh(); } evalBadges(); })
        .catch(function () { queuePush(ev); });
    } else queuePush(ev);
    toastPet('喂了' + f.emoji + f.name + '，今日亲密度 +' + f.affection + '（' + state.affection + '/100）！');
    return true;
  }
  /* ---------- 打卡与徽章 ---------- */
  function checkin(cb) {
    if (!state) { if (cb) cb(); return; }
    var today = localDate();
    if (state.last_checkin === today) { if (cb) cb(); return; }
    var r = checkinCalc(state.last_checkin, state.checkin_days, today);
    state.checkin_days = r.days;
    state.checkin_total = (state.checkin_total || 0) + 1;
    state.last_checkin = today;
    saveLocal(state); refresh();
    var txid = 'checkin_' + sid + '_' + today;
    if (DB.ok()) {
      DB.setCheckin(sid, state.checkin_days, state.checkin_total, today, 0, txid)
        .then(function () { evalBadges(); if (cb) cb(); }).catch(function () { queuePush({ txid: txid, kind: 'checkin', days: state.checkin_days, total: state.checkin_total, today: today, dExp: 0, ts: Date.now() }); if (cb) cb(); });
    } else {
      queuePush({ txid: txid, kind: 'checkin', days: state.checkin_days, total: state.checkin_total, today: today, dExp: 0, ts: Date.now() });
      if (cb) cb();
    }
    toastPet('🔥 连续打卡 ' + state.checkin_days + ' 天');
    bubble(petLine('login'));
  }
  function evalBadges() {
    if (!state) return [];
    var codes = evalBadgeCodes(state);
    var fresh = codes.filter(function (c) {
      return !state.badges.some(function (b) { return (b.code || b) === c; });
    });
    if (!fresh.length) return [];
    fresh.forEach(function (c) { state.badges.push({ code: c, at: Date.now() }); });
    saveLocal(state); refresh();
    fresh.forEach(function (c) {
      var b = PET_BADGES.filter(function (x) { return x.code === c; })[0];
      if (b) toastPet(b.emoji + ' 解锁成就：' + b.name);
    });
    return fresh;
  }
  function flushBadges() {
    if (DB.ok() && state && state.badges.length) {
      DB.setBadges(sid, state.badges).catch(function () {});
      DB.setMilestones(sid, state.milestones, state.affection, state.daily_count, state.daily_date, state.aff_date).catch(function () {});
    }
  }

  /* ---------- 渲染 ---------- */
  function img(species, stage) {
    var sp = species || 'cat';
    var art = petArtStage((stage || 0) + 1);  /* stage是0基索引，转成Lv再映射 */
    /* 兔/龙未生成 grow 形态，回退 baby */
    if (art === 1 && (sp === 'rabbit' || sp === 'dragon')) art = 0;
    return 'img/pet/' + sp + '_' + ['baby', 'grow', 'adult'][art] + '.png';
  }
  function speciesName(sp) {
    var s = PET_SPECIES.filter(function (x) { return x.id === sp; })[0];
    return s ? s.name : '宠物';
  }
  function speciesEmoji(sp) {
    var s = PET_SPECIES.filter(function (x) { return x.id === sp; })[0];
    return s ? s.emoji : '🐾';
  }
  function levelName(lv) { return PET_LEVEL_NAMES[lv] || '幼崽'; }
  function patUsed() {
    if (!state || state.pat_date !== localDate()) return 0;
    return Math.min(PET_PAT_DAILY_MAX, +state.pat_count || 0);
  }
  function refresh() {
    var fab = document.getElementById('petFab');
    if (!fab) return;
    if (!state || !state.species) {
      fab.classList.add('hide');
      if (R) { try { R.pause(); } catch (e) {} }
      return;
    }
    fab.classList.remove('hide');
    if (R) { try { R.resume(); } catch (e) {} }
    var lv = stageFor(state.exp);
    var isMax = lv >= PET_LEVEL_EXP.length - 1;
    fab.classList.toggle('max', isMax);
    /* 优先渲染活的像素/3D 角色；不可用时回退静态图 */
    var ok3d = false;
    try { ok3d = !!(R && R.set(state.species, lv)); } catch (e) { ok3d = false; }
    var imgEl = document.getElementById('petImg');
    if (imgEl) {
      if (ok3d) imgEl.style.display = 'none';
      else {
        imgEl.src = img(state.species, lv);
        imgEl.onerror = function () {
          this.style.display = 'none';
          var em = document.getElementById('petEmoji');
          if (em) { em.textContent = speciesEmoji(state.species); em.style.display = 'block'; }
        };
        imgEl.style.display = '';
      }
    }
    var em = document.getElementById('petEmoji');
    if (em && ok3d) em.style.display = 'none';
    var lvEl = document.getElementById('petLv');
    if (lvEl) lvEl.textContent = 'Lv' + (lv + 1) + (isMax ? ' 👑' : '');
    var nm = document.getElementById('petName');
    if (nm) nm.textContent = levelName(lv) + '·' + speciesName(state.species);
    /* 进度环 */
    updateRing(lv);
    renderPanel();
  }
  function updateRing(lv) {
    var ring = document.getElementById('petRingFg');
    if (!ring) return;
    var C = 2 * Math.PI * 29;  /* 182.2 */
    var b = levelBounds(lv);
    var pct;
    if (b.next === null) pct = 1;
    else pct = Math.max(0, Math.min(1, (state.exp - b.cur) / (b.next - b.cur)));
    ring.style.strokeDasharray = C;
    ring.style.strokeDashoffset = (C * (1 - pct)).toFixed(1);
  }
  function renderPanel() {
    var box = document.getElementById('petPanelBody');
    if (!box || !state) return;
    var lv = stageFor(state.exp);
    var isMax = lv >= PET_LEVEL_EXP.length - 1;
    var b = levelBounds(lv);
    var pct = isMax ? 100 : Math.max(0, Math.min(100, Math.round((state.exp - b.cur) / (b.next - b.cur) * 100)));
    var remain = isMax ? 0 : (b.next - state.exp);
    var act = PET_AFFECTION_ACTS[affectionAct(state.affection)];
    var html = '<div class="pet-head">' +
      '<div class="pet-avatar">' + speciesEmoji(state.species) + '</div>' +
      '<div><b>' + levelName(lv) + '·' + speciesName(state.species) + '</b> ' + PET_LEVEL_EMOJI[lv] +
      (isMax ? ' <span style="color:#d97706;font-size:11px">满级 👑</span>' : '') +
      '<div class="tiny">' + act.emoji + ' ' + act.name + ' · ' + state.checkin_days + ' 天连续打卡 · ' + (state.name || '') + ' ' + (state.cls || '') + '</div></div></div>' +
      '<div class="pet-stat"><span>经验 ' + state.exp + '</span><span>积分 ' + state.coins + '</span><span>答对 ' + state.correct_total + '</span></div>' +
      '<div class="pet-track"><div class="pet-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="tiny">' + (isMax ? '🏆 已达传说满级！' : ('再答 <b>' + remain + '</b> 题升到「' + levelName(lv + 1) + '」')) + '</div>' +
      '<div class="pet-track" style="margin-top:6px"><div class="pet-fill" style="width:' + Math.round(state.affection) + '%;background:linear-gradient(90deg,#f472b6,#fb7185)"></div></div>' +
      '<div class="tiny">💞 今日亲密度 ' + state.affection + '/100（每天 0 点清零） · 摸头 ' + patUsed() + '/' + PET_PAT_DAILY_MAX + '（每日上限） · 今日答对 ' + state.daily_count + '/' + PET_DAILY_GOAL + ' 题' + (state.daily_count >= PET_DAILY_GOAL ? ' ✅已达标' : '') + '</div>' +
      '<div class="pet-tabs"><button class="pet-tab on" data-pt="food">🍖 食物</button>' +
      '<button class="pet-tab" data-pt="badge">🏅 成就</button></div>' +
      '<div class="pet-tabbody" id="petTabBody"></div>';
    box.innerHTML = html;
    var body = document.getElementById('petTabBody');
    showTab('food', body);
    Array.prototype.forEach.call(box.querySelectorAll('.pet-tab'), function (btn) {
      btn.onclick = function () {
        Array.prototype.forEach.call(box.querySelectorAll('.pet-tab'), function (x) { x.classList.remove('on'); });
        btn.classList.add('on');
        showTab(btn.getAttribute('data-pt'), body);
      };
    });
  }
  function showTab(tab, body) {
    if (!body) return;
    if (tab === 'food') {
      body.innerHTML = PET_FOODS.map(function (f) {
        return '<button class="pet-food" onclick="Pet.buy(\'' + f.id + '\')">' + f.emoji + ' ' + f.name +
          '<span class="tiny">' + f.price + ' 分 / 💞+' + f.affection + '</span></button>';
      }).join('') + '<div class="tiny" style="margin-top:6px">食物增加今日亲密度（每天上限 100，次日 0 点清零），解锁更多互动动作</div>';
    } else {
      body.innerHTML = '<div class="pet-badges">' + PET_BADGES.map(function (b) {
        var got = state.badges.some(function (x) { return (x.code || x) === b.code; });
        return '<div class="pet-badge ' + (got ? 'got' : '') + '" title="' + b.desc + '">' + b.emoji + '<span>' + b.name + '</span></div>';
      }).join('') + '</div>';
    }
  }
  function togglePanel() {
    var p = document.getElementById('petPanel');
    if (!p) return;
    p.classList.toggle('hide');
    if (!p.classList.contains('hide')) { refresh(); bubble(petLine('pet')); }
  }

  /* ---------- 互动：点摸头（每日亲密度上限 5）/ 动作 / 气泡 / 连击 ---------- */
  function pat3d() {
    if (R) { try { R.emote('pat'); } catch (e) {} }
    else happy();
  }
  function pat() {
    if (!state || !state.species) return;
    var now = Date.now();
    if (now - lastPatAt < 250) return;  /* 防连点过快 */
    lastPatAt = now;
    patTodayCount++;
    var today = localDate();
    if (state.pat_date !== today) { state.pat_date = today; state.pat_count = 0; }
    if (state.aff_date !== today) { state.affection = 0; state.aff_date = today; saveLocal(state); }
    var used = patUsed();
    var inc = used < PET_PAT_DAILY_MAX ? Math.min(1, PET_PAT_DAILY_MAX - used) : 0;
    if (inc > 0 && state.affection < PET_MAX_AFFECTION) {
      state.affection = Math.min(PET_MAX_AFFECTION, state.affection + inc);
      state.pat_count = used + inc;
      var before = affectionAct(state.affection - inc);
      var after = affectionAct(state.affection);
      saveLocal(state);
      if (after > before) {
        var act = PET_AFFECTION_ACTS[after];
        toastPet('💞 解锁新互动：' + act.name + ' ' + act.emoji);
        doAct(act.name);
      }
      /* 每日摸头：服务端 pet_apply 会再次校验当天 5 点上限 */
      if (DB.ok()) {
        DB.applyRewards({
          txid: 'pat_' + sid + '_' + today + '_' + used, sid: sid,
          dExp: 0, dCoins: 0, kind: 'pat', correct: 0, dAff: inc
        }).then(function (r) { if (r) { state = normalize(r); saveLocal(state); refresh(); } }).catch(function () {});
      }
    }
    refresh();
    pat3d();
    if (!inc || state.affection >= PET_MAX_AFFECTION) {
      bubble(state.affection >= PET_MAX_AFFECTION ? '今天的亲密度已满 100 啦，明天再来陪我吧～' : '今天摸头次数用完啦，明天再来摸我吧～');
    } else bubble(petLine('pet'));
    /* 连点彩蛋：只播特效，不再偷偷加亲密度 */
    if (patTodayCount >= 10) { patTodayCount = 0; egg(); }
  }
  function doAct(name) {
    var map = {
      '蹭手': 'pat', '打呼噜': 'nod', '翻肚皮': 'spin',
      '撒娇': 'happy', '最佳搭档': 'level'
    };
    var cls = { '蹭手': 'pet-shy', '打呼噜': 'pet-nod', '翻肚皮': 'pet-roll', '撒娇': 'pet-hop', '最佳搭档': 'pet-hop' }[name];
    var body = document.getElementById('petBody');
    if (body && cls) {
      body.classList.remove(cls); void body.offsetWidth; body.classList.add(cls);
      setTimeout(function () { body.classList.remove(cls); }, 950);
    }
    if (R) {
      try { R.emote(map[name] || 'happy'); } catch (e) { happy(); }
    } else happy();
    var act = PET_AFFECTION_ACTS.filter(function (a) { return a.name === name; })[0];
    bubble(act ? act.line : petLine('pet'));
  }
  function bubble(msg) {
    var el = document.getElementById('petBubble');
    if (!el || !msg) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  function showCombo(n) {
    var d = document.createElement('div');
    d.className = 'pet-combo';
    d.textContent = '🔥 ' + n + ' 连击！';
    d.style.color = n >= 10 ? '#fde047' : (n >= 5 ? '#fb923c' : '#fff');
    document.body.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1250);
    happy();
  }
  function egg() {
    var d = document.createElement('div');
    d.className = 'pet-egg';
    d.innerHTML = '🎊 <b>隐藏彩蛋！</b><br><span style="font-size:14px">' + speciesName(state.species) + '开心地转了个圈圈～<br>（纯表演，亲密度不额外增加）</span>';
    document.body.appendChild(d);
    if (R) { try { R.emote('spin'); } catch (e) {} }
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2600);
  }
  /* 随机待机动作（答题时静默，避免干扰） */
  function idleAct() {
    scheduleIdle();  /* 无论是否执行都先排下一次 */
    if (!state || !state.species) return;
    var quiz = document.getElementById('scr-quiz');
    if (quiz && !quiz.classList.contains('hide')) return;  /* 答题中不打断 */
    var panel = document.getElementById('petPanel');
    if (panel && !panel.classList.contains('hide')) return; /* 小屋打开时不打扰 */
    var body = document.getElementById('petBody');
    if (!body) return;
    var acts = ['pet-nod', 'pet-stretch', 'pet-hop', 'pet-shy'];
    var cls = acts[Math.floor(Math.random() * acts.length)];
    body.classList.remove(cls); void body.offsetWidth; body.classList.add(cls);
    setTimeout(function () { body.classList.remove(cls); }, 1000);
    if (R) {
      try { R.emote({ 'pet-nod': 'nod', 'pet-stretch': 'stretch', 'pet-hop': 'happy', 'pet-shy': 'pat' }[cls]); } catch (e) {}
    }
    /* 偶尔冒一句 */
    if (Math.random() < 0.35) bubble(petLine('login'));
  }
  function scheduleIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(idleAct, 8000 + Math.random() * 7000);
  }

  /* ---------- 动画 ---------- */
  function floatText(txt) {
    var fab = document.getElementById('petFab');
    if (!fab) return;
    var d = document.createElement('div');
    d.className = 'pet-float'; d.textContent = txt;
    fab.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 950);
  }
  function happy() {
    if (R) { try { if (R.active()) { R.emote('happy'); return; } } catch (e) {} }
    var im = document.getElementById('petImg');
    var el = im && im.style.display !== 'none' ? im : document.getElementById('petEmoji');
    if (!el) return;
    el.classList.remove('pet-happy');
    void el.offsetWidth;
    el.classList.add('pet-happy');
    clearTimeout(animTimer);
    animTimer = setTimeout(function () { el.classList.remove('pet-happy'); }, 480);
  }
  function nod() {
    if (R) { try { if (R.active()) { R.emote('sad'); return; } } catch (e) {} }
    var body = document.getElementById('petBody');
    if (!body) return;
    body.classList.remove('pet-nod'); void body.offsetWidth; body.classList.add('pet-nod');
    setTimeout(function () { body.classList.remove('pet-nod'); }, 650);
  }
  function levelUp(lv) {
    var fab = document.getElementById('petFab');
    if (!fab) return;
    fab.classList.remove('pet-up');
    void fab.offsetWidth;
    fab.classList.add('pet-up');
    setTimeout(function () { fab.classList.remove('pet-up'); }, 700);
    bubble(petLine('levelup'));
    toastPet('🎉 升级啦！Lv' + (lv + 1) + ' 「' + levelName(lv) + '」');
    if (R) { try { R.emote('level'); } catch (e) {} }
    refresh();  /* 3D 角色同步切换到新体型；静态兜底同步换图 */
    if (lv >= PET_LEVEL_EXP.length - 1) graduate();
  }
  function graduate() {
    /* 全屏毕业庆典 */
    var wrap = document.createElement('div');
    wrap.className = 'pet-grad';
    var banner = document.createElement('div');
    banner.className = 'banner';
    banner.innerHTML = '🏆 传说毕业！<br><span style="font-size:14px">你和' + (state ? speciesName(state.species) : '宠物') + '走到了最后 🎓</span>';
    wrap.appendChild(banner);
    var colors = ['#fde047','#f472b6','#60a5fa','#4ade80','#fb923c'];
    for (var i = 0; i < 60; i++) {
      var c = document.createElement('i');
      c.className = 'confetti';
      c.style.left = (Math.random() * 100) + '%';
      c.style.background = colors[i % colors.length];
      c.style.animationDuration = (2 + Math.random() * 2) + 's';
      c.style.animationDelay = (Math.random() * 0.6) + 's';
      wrap.appendChild(c);
    }
    document.body.appendChild(wrap);
    setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }, 3600);
    bubble(petLine('full'));
  }
  function toastPet(msg) {
    var t = document.getElementById('petToast');
    if (!t) { if (window.toast) window.toast(msg); return; }
    t.textContent = msg;
    t.classList.remove('hide');
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.classList.add('hide'); }, 2200);
  }
  /* 答题开始时重置连击（由 finish / startQuiz 调用） */
  function resetCombo() { combo = 0; }
  function init() { refresh(); scheduleIdle(); }
  function get() { return state; }
  function setSid(s) { sid = s; }

  return {
    afterLogin: afterLogin, choose: choose, flush: flush, init: init, get: get, setSid: setSid,
    onAnswer: onAnswer, onWrong: onWrong, commitSession: commitSession, apply: apply, resetCombo: resetCombo,
    buy: buy, checkin: checkin, evalBadges: evalBadges,
    pat: pat, doAct: doAct, graduate: graduate, levelUp: levelUp,
    togglePanel: togglePanel, refresh: refresh, img: img,
    speciesName: speciesName, speciesEmoji: speciesEmoji, levelName: levelName,
    toast: toastPet
  };
})();
window.Pet = Pet;
