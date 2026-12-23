/* ============================================================================
   做题总合格率（学生端专属 · 纯只读计算）
   ----------------------------------------------------------------------------
   口径：累计答对小题数 ÷ 累计作答小题数（该学生自己的全部历史记录）
   范围：自由练习 / 模考卷 / 在线统考，全部计入；历史记录一条不改、不重算。
   数据源：DB.records(sid) 云端成绩 + 本机兜底记录（按内容指纹去重）；
           演练模式下 DB.records 已返回本机演练记录，不再重复合并兜底记录。
   实时：每提交一道小题 bump() 立即刷新；交卷后 commit() 按已落库的记录重算。
   红线：全过程只有 select 读，没有任何 insert / update / delete；
         教师端不引用本文件，教师端页面与数据均保持原样。
   解锁：累计答题满 500 题才显示准确率；未达标只显示解锁进度（不改任何数据）。
   ========================================================================== */
(function () {
  if (typeof window === 'undefined') return;

  var H = { total: 0, correct: 0 };   /* 已落库记录累计 */
  var P = { total: 0, correct: 0 };   /* 本轮答题尚未结算的乐观增量 */
  var MIN_TOTAL = 500;                /* 累计作答满 500 题才显示准确率 */
  var sid = '', loading = false, again = false;

  function el(id) { return document.getElementById(id); }
  function txt(id, v) { var e = el(id); if (e) e.textContent = v; }
  function isDrill() { return !!(window.IS_DRILL && window.IS_DRILL()); }

  function localRecs(s) {
    try { return JSON.parse(localStorage.getItem('mzzk_rec_' + s) || '[]'); } catch (e) { return []; }
  }
  /* 与「我的记录」页完全相同的去重指纹，避免同一次交卷在云端/本机各算一遍 */
  function fp(r) {
    return (r.done_at || '') + '|' + (r.kind || '') + '|' + (r.paper || '') + '|' + (r.correct || 0);
  }
  function sum(rows) {
    var t = 0, c = 0;
    (rows || []).forEach(function (r) {
      var tot = Number(r.total) || 0, cor = Number(r.correct) || 0;
      if (tot > 0) { t += tot; c += Math.max(0, Math.min(cor, tot)); }
    });
    return { total: t, correct: c };
  }
  function merge(cloud, local) {
    var seen = {}, out = [];
    (cloud || []).concat(isDrill() ? [] : (local || [])).forEach(function (r) {
      if (!r) return;
      var k = fp(r);
      if (seen[k]) return;
      seen[k] = 1; out.push(r);
    });
    return out;
  }
  function calc() {
    var t = H.total + P.total, c = H.correct + P.correct;
    return { total: t, correct: c, wrong: t - c, rate: t ? Math.round(c / t * 100) : null };
  }

  /* 累计准确率解锁门槛：总答题数 >= 500 才显示，未达标只显示进度 */
  function unlocked(d) { return !!d && d.total >= MIN_TOTAL; }
  function px(d) { return Math.min(100, Math.round(d.total / MIN_TOTAL * 100)); }

  function paint() {
    var d = calc(), open = unlocked(d);
    /* 未达 500 题：所有累计准确率一律不显示，只给解锁进度 */
    var rate = open ? (d.rate + '%') : '未解锁';
    var color = !open ? '#8b95a3' : (d.rate >= 80 ? '#10a35f' : (d.rate >= 60 ? '#0b6f66' : '#c07a00'));
    txt('prRate', rate);
    txt('prTotal', d.total);
    txt('prOk', d.correct);
    txt('prWrong', d.wrong);
    txt('prMiniRate', open ? rate : '—');
    txt('prMiniDetail', open
      ? ('累计作答 ' + d.total + ' 题 · 答对 ' + d.correct + ' 题')
      : ('累计作答 ' + d.total + ' / ' + MIN_TOTAL + ' 题，满 ' + MIN_TOTAL + ' 题后显示准确率'));
    txt('rsTotalRate', open ? rate : '—');
    ['prRate', 'prMiniRate', 'rsTotalRate'].forEach(function (id) {
      var e = el(id); if (e) e.style.color = color;
    });
    var fill = el('prBarFill');
    if (fill) fill.style.width = (open ? d.rate : px(d)) + '%';
    var tip = el('prTip');
    if (tip) tip.textContent = open
      ? '统计范围：自由练习 / 模考卷 / 在线统考的全部历史作答，每答一题即时更新。'
      : ('累计答题满 ' + MIN_TOTAL + ' 题后显示准确率，当前 ' + d.total + ' / ' + MIN_TOTAL + ' 题（还差 ' + (MIN_TOTAL - d.total) + ' 题）。');
  }

  /* 重新读取已落库记录并刷新显示；交卷后由 commit() 调用 */
  function refresh(s) {
    if (s) sid = s;
    if (!sid) { paint(); return Promise.resolve(); }
    if (loading) { again = true; return Promise.resolve(); }
    loading = true;
    var local = localRecs(sid);
    var p = (window.DB && window.DB.ok && DB.ok())
      ? (DB.recordsAll ? DB.recordsAll({ sid: sid }) : DB.records({ sid: sid, limit: 20000 }))
      : Promise.resolve([]);
    return Promise.resolve(p).then(function (cloud) {
      H = sum(merge(cloud || [], local));
      P = { total: 0, correct: 0 };
      paint();
    }).catch(function () {
      H = sum(local);
      P = { total: 0, correct: 0 };
      paint();
    }).then(function () {
      loading = false;
      if (again) { again = false; return refresh(); }
    });
  }

  var PassRate = {
    /* 每答一题立即 +1，数字实时变化 */
    bump: function (ok) {
      P.total++;
      if (ok) P.correct++;
      paint();
    },
    /* 交卷：本地记录已同步写入，重算后数字不会回退 */
    commit: function () { return refresh(); },
    /* 进入主页 / 登录 / 返回主页时重新对齐云端数据 */
    refresh: function (s) { return refresh(s); },
    reset: function () {
      sid = ''; H = { total: 0, correct: 0 }; P = { total: 0, correct: 0 };
      paint();
    },
    render: paint,
    get: calc,
    MIN_TOTAL: MIN_TOTAL,
    isUnlocked: function () { return unlocked(calc()); },
    /* 供自动化自测注入 */
    _setBase: function (t, c) { H = { total: t, correct: c }; P = { total: 0, correct: 0 }; paint(); }
  };

  window.PassRate = PassRate;
})();
