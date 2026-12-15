/* =============================================================================
   grading.js —— 成绩判定统一口径（教师端 / 学生端共用）
   -----------------------------------------------------------------------------
   · 合格线 = 卷面满分的 60%（默认满分 50 分 → 30 分合格）
   · 仅「模考卷 exam」与「在线统考 uniform」参与合格判定
   · 「自由练习 practice」只有答对题数，无分数概念，不参与判定
   · 满分取值优先级：记录里的 full_score → 试卷配置 totalScore → 小题数 × 2 → 50
   ========================================================================== */
var GRADING = (function () {
  var PASS_RATIO = 0.6;
  var DEFAULT_FULL = 50;
  var papers = [];

  /* 注入当前可用试卷列表（教师端 PaperEditor / 学生端 PP），用于回填历史记录满分 */
  function setPapers(list) {
    papers = (list || []).map(function (p) {
      return { id: p.id, title: p.title, totalScore: Number(p.totalScore) || 0 };
    }).filter(function (p) { return p.totalScore > 0; });
    return papers.length;
  }

  /* 是否为「有分数」的考试记录 */
  function scored(r) {
    return !!r && (r.kind === 'exam' || r.kind === 'uniform');
  }

  /* 该条记录的卷面满分 */
  function fullOf(r) {
    if (!scored(r)) return 0;
    var f = Number(r.full_score);
    if (f > 0) return f;
    if (r.paper) {
      for (var i = 0; i < papers.length; i++) {
        if (papers[i].title === r.paper || papers[i].id === r.paper) return papers[i].totalScore;
      }
    }
    /* 历史记录未存满分：真题结构卷 25 小题 × 2 分 = 50 分 */
    var t = Number(r.total);
    return t > 0 ? t * 2 : DEFAULT_FULL;
  }

  function lineOf(r) { return Math.round(fullOf(r) * PASS_RATIO * 10) / 10; }

  /* 'pass' | 'fail' | null（null 表示该记录不参与合格判定） */
  function verdict(r) {
    if (!scored(r)) return null;
    var s = Number(r.score);
    if (!isFinite(s)) return null;
    return s >= lineOf(r) ? 'pass' : 'fail';
  }

  function label(r) {
    var v = verdict(r);
    return v === 'pass' ? '合格' : (v === 'fail' ? '不合格' : '—');
  }

  /* 得分显示：模考/统考 = 得分 / 满分；练习 = 答对 / 题数 */
  function scoreText(r) {
    if (!r) return '—';
    if (!scored(r)) return (Number(r.correct) || 0) + ' / ' + (Number(r.total) || 0) + ' 题';
    var s = Number(r.score);
    return (isFinite(s) ? s : '—') + ' / ' + fullOf(r) + ' 分';
  }

  /* 每个学生最近一次考试记录：{ key: { r, t } } */
  function latestByStudent(recs) {
    var map = {};
    (recs || []).forEach(function (r) {
      if (!scored(r)) return;
      var k = r.sid || (r.name + '@' + (r.cls || ''));
      var t = new Date(r.done_at || 0).getTime();
      if (!map[k] || t > map[k].t) map[k] = { r: r, t: t };
    });
    return map;
  }

  /* 按班级汇总：只统计该班名单内的学生，名单外的历史记录不计入 */
  function summarize(students, examRecs) {
    var allowed = {};
    (students || []).forEach(function (s) {
      allowed[s.sid || (s.name + '@' + (s.cls || ''))] = 1;
    });
    var latest = latestByStudent(examRecs);
    var pass = 0, fail = 0;
    Object.keys(latest).forEach(function (k) {
      if (!allowed[k]) return;
      if (verdict(latest[k].r) === 'pass') pass++; else fail++;
    });
    /* 未参加 = 名单里有、但没有任何「有分数」的考试记录的学生（只做自由练习不算参加） */
    var joined = {};
    (examRecs || []).forEach(function (r) {
      if (!scored(r)) return;
      joined[r.sid || (r.name + '@' + (r.cls || ''))] = 1;
    });
    var absent = (students || []).filter(function (s) {
      return !joined[s.sid || (s.name + '@' + (s.cls || ''))];
    }).length;
    return {
      pass: pass, fail: fail, absent: absent,
      joined: pass + fail,
      total: (students || []).length,
      rate: (pass + fail) ? Math.round(pass / (pass + fail) * 100) : 0
    };
  }

  return {
    PASS_RATIO: PASS_RATIO,
    DEFAULT_FULL: DEFAULT_FULL,
    setPapers: setPapers,
    scored: scored,
    fullOf: fullOf,
    lineOf: lineOf,
    verdict: verdict,
    label: label,
    scoreText: scoreText,
    latestByStudent: latestByStudent,
    summarize: summarize
  };
})();
window.GRADING = GRADING;
