/* =============================================================================
   答题节奏模块（学生端 + 教师端共用）

   A. 最少思考时长：由题目难度 lv 决定 5 / 8 / 10 秒，
      音频听辨 / 双空 / 识谱 / 图片选项各 +2 秒，封顶 10 秒。
      按「答题单元」累加：单题=该题秒数，题组=组内各小题秒数之和。
      只作用于自由练习与错题本；模考卷、在线统考、PK 对战豁免。
   B. 疑似秒答排查：历史记录只有整场 used 与题数 total，
      故用「平均每题秒数」判定：题数 >= 5 且 used/total <= 3 秒。
      used = 0 单列为「疑似连点 / 脚本」。只标记，不改任何成绩。
   ========================================================================== */
(function (root) {
  'use strict';
  var MIN_Q = 5;        /* 至少 5 题才判定，避免 1~2 题的误伤 */
  var FAST_S = 3;       /* 平均每题 <= 3 秒 */
  var CAP_S = 10;       /* 单题最长等待，落在用户要求的 5~10 秒区间 */

  /* ---------- A. 最少思考时长 ---------- */
  function enabled(S) {
    return !!S && S.kind === 'practice' && !S.pkMode;
  }
  function qSeconds(q, hasAudio) {
    if (!q) return 5;
    var lv = Number(q.lv) || 1;
    var s = lv >= 3 ? 10 : (lv === 2 ? 8 : 5);
    if (hasAudio) s += 2;                       /* 需要先听音频片段 */
    if (q.dual) s += 2;                         /* 一题两空 */
    if (q.score || q.score2) s += 2;            /* 识谱 / 拍号题 */
    if (q.imgs || q.imgOnly) s += 2;           /* 图片选项题 / 题卡图片题 */
    return Math.min(CAP_S, s);
  }
  function unitSeconds(u) {
    if (!u) return 0;
    var hasAudio = !!(u.au && u.au.file);
    var qs = (u.type === 'group') ? (u.qs || []) : [u.q || u];
    return qs.reduce(function (a, q) { return a + qSeconds(q, hasAudio); }, 0);
  }

  /* ---------- B. 历史疑似秒答排查 ---------- */
  function isFast(r) {
    if (!r) return false;
    var t = Number(r.total) || 0, u = Number(r.used);
    return t >= MIN_Q && isFinite(u) && u >= 0 && (u / t) <= FAST_S;
  }
  function isZero(r) { return isFast(r) && (Number(r.used) || 0) === 0; }

  function analyze(records, students, clsOf) {
    records = records || [];
    var fast = records.filter(isFast);
    var by = {};
    fast.forEach(function (r) {
      var k = r.sid || (r.name + '@' + (r.cls || ''));
      var a = by[k];
      if (!a) {
        a = by[k] = {
          key: k, name: r.name || '—',
          cls: r.cls || (typeof clsOf === 'function' && clsOf(r)) || '未分班',
          n: 0, qs: 0, ok: 0, min: 999, zero: 0, rate: 0, rows: []
        };
      }
      var spq = (Number(r.used) || 0) / (Number(r.total) || 1);
      a.n++;
      a.qs += Number(r.total) || 0;
      a.ok += Number(r.correct) || 0;
      if (spq < a.min) a.min = spq;
      if ((Number(r.used) || 0) === 0) a.zero++;
      a.rows.push({
        at: r.done_at || '', kind: r.kind || '', paper: r.paper || '',
        total: Number(r.total) || 0, used: Number(r.used) || 0,
        correct: Number(r.correct) || 0, spq: spq,
        zero: (Number(r.used) || 0) === 0
      });
    });
    var list = Object.keys(by).map(function (k) {
      var a = by[k];
      a.rate = a.qs ? Math.round(a.ok * 100 / a.qs) : 0;
      a.rows.sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); });
      return a;
    }).sort(function (a, b) { return b.n - a.n || a.min - b.min; });

    function sum(arr, f) { return arr.reduce(function (s, x) { return s + f(x); }, 0); }
    var totalQ = sum(records, function (r) { return Number(r.total) || 0; });
    var totalOk = sum(records, function (r) { return Number(r.correct) || 0; });
    var fastQ = sum(fast, function (r) { return Number(r.total) || 0; });
    var fastOk = sum(fast, function (r) { return Number(r.correct) || 0; });
    return {
      list: list,
      recTotal: records.length,
      fastCount: fast.length,
      zeroCount: fast.filter(isZero).length,
      people: list.length,
      fastRate: fastQ ? Math.round(fastOk * 100 / fastQ) : 0,
      allRate: totalQ ? Math.round(totalOk * 100 / totalQ) : 0,
      cleanRate: (totalQ - fastQ) ? Math.round((totalOk - fastOk) * 100 / (totalQ - fastQ)) : 0
    };
  }

  root.PACING = {
    MIN_Q: MIN_Q, FAST_S: FAST_S, CAP_S: CAP_S,
    enabled: enabled, qSeconds: qSeconds, unitSeconds: unitSeconds,
    isFast: isFast, isZero: isZero, analyze: analyze
  };
})(typeof window !== 'undefined' ? window : globalThis);
