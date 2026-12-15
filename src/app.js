/* ===========================================================
   页面逻辑：首页 / 答题 / 成绩 / 错题本 / 知识速查 / 音频管理
   =========================================================== */
const PAPERS = PAPERS_A.concat(PAPERS_B);
const SCORE_PER = 2, TOTAL_MIN = 20;

const K = { prog: 'mzzk_prog_v1', wrong: 'mzzk_wrong_v1', mode: 'mzzk_mode_v1' };
/* 学生隔离：除"模式"外，所有进度都按当前学生档案分开存放 */
function curSid() { return (window.CUR && CUR.sid) ? CUR.sid : '_anon'; }
function lskey(k) { return k === K.mode ? k : k + '::' + curSid(); }
function load(k, def) { try { const v = JSON.parse(localStorage.getItem(lskey(k))); return v == null ? def : v; } catch (e) { return def; } }
function save(k, v) { try { localStorage.setItem(lskey(k), JSON.stringify(v)); } catch (e) {} }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function $(s) { return document.querySelector(s); }
function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }

const S = {
  view: 'home', mode: load(K.mode, 'practice'),
  paper: null, idx: 0, answers: [], locked: [],
  t0: 0, tick: null, plays: {}, finished: false
};

/* ---------------- 提示 ---------------- */
let _toast = null;
function toast(msg) {
  if (_toast) _toast.remove();
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = msg;
  document.body.appendChild(d); _toast = d;
  setTimeout(function () { if (d.parentNode) d.remove(); }, 1900);
}

/* ---------------- 视图切换 ---------------- */
function go(v) {
  S.view = v;
  $$('section[data-view]').forEach(function (s) { s.classList.toggle('hidden', s.dataset.view !== v); });
  window.scrollTo(0, 0);
}

/* ---------------- 首页 ---------------- */
function paperStat(pid) { const p = load(K.prog, {}); return p[pid] || { best: null, done: 0, times: 0, answers: null }; }
function setStat(pid, obj) { const p = load(K.prog, {}); p[pid] = Object.assign(paperStat(pid), obj); save(K.prog, p); }

function renderHome() {
  const prog = load(K.prog, {});
  const ids = PAPERS.map(function (p) { return p.id; });
  const doneN = ids.filter(function (i) { return prog[i] && prog[i].done; }).length;
  const scored = ids.filter(function (i) { return prog[i] && prog[i].best != null; });
  const avg = scored.length ? Math.round(scored.reduce(function (s, i) { return s + prog[i].best; }, 0) / scored.length) : 0;
  const wrongs = load(K.wrong, []).length;

  $('#hero-stat').innerHTML =
    '<div>已练套数<b>' + doneN + ' / ' + PAPERS.length + '</b></div>' +
    '<div>平均得分<b>' + (avg || '—') + '</b></div>' +
    '<div>错题本<b>' + wrongs + ' 题</b></div>';

  $('#papers').innerHTML = PAPERS.map(function (p, i) {
    const st = paperStat(p.id);
    const pend = st.answers && !st.done ? ' · 未完成' : '';
    return '<div class="pcard">' +
      '<div class="pcard-top"><div class="pno">' + (i + 1) + '</div>' +
      '<div style="min-width:0"><h3>' + esc(p.name) + '</h3>' +
      '<div class="pmeta">' + esc(p.level) + ' · ' + esc(p.desc) + pend + '</div></div></div>' +
      '<div class="bar"><i style="width:' + (st.best != null ? Math.round(st.best / (15 * SCORE_PER) * 100) : 0) + '%"></i></div>' +
      '<div class="pmeta">' + (st.best != null ? '<span class="best">最佳 ' + st.best + ' 分</span>' : '尚未测试') +
      '<span style="float:right">15 题 · 30 分 · 20 分钟</span></div>' +
      '<div class="pcard-btns"><button class="pbtn main" data-go="' + p.id + '">' + (st.answers && !st.done ? '继续答题' : '开始答题') + '</button>' +
      (st.answers || st.best != null ? '<button class="pbtn ghost" data-reset="' + p.id + '">重置</button>' : '') +
      '</div></div>';
  }).join('');

  $$('#papers [data-go]').forEach(function (b) { b.onclick = function () { startPaper(b.dataset.go); }; });
  $$('#papers [data-reset]').forEach(function (b) {
    b.onclick = function () { setStat(b.dataset.reset, { answers: null, done: 0 }); renderHome(); toast('已重置本套进度'); };
  });
  $('#mode-practice').classList.toggle('on', S.mode === 'practice');
  $('#mode-exam').classList.toggle('on', S.mode === 'exam');
}

/* ---------------- 答题 ---------------- */
function startPaper(pid) {
  const p = PAPERS.filter(function (x) { return x.id === pid; })[0];
  if (!p) return;
  const st = paperStat(pid);
  S.paper = p; S.idx = 0; S.finished = false; S.plays = {};
  S.answers = (st.answers && !st.done) ? st.answers.slice() : new Array(p.qs.length).fill(null);
  S.locked = S.answers.map(function (a) { return a != null; });
  S.t0 = Date.now();
  clearInterval(S.tick);
  if (S.mode === 'exam') {
    $('#timer').textContent = fmt(TOTAL_MIN * 60);
    S.tick = setInterval(function () {
      const left = TOTAL_MIN * 60 - Math.floor((Date.now() - S.t0) / 1000);
      const el = $('#timer');
      if (left <= 0) { clearInterval(S.tick); toast('考试时间到，自动交卷'); submit(); return; }
      el.textContent = fmt(left);
      el.classList.toggle('low', left <= 120);
    }, 500);
  }
  if (S.mode !== 'exam') {
    $('#timer').textContent = '—';
    $('#timer').classList.remove('low');
  }
  go('exam');
  renderQ();
}
function fmt(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return m + ':' + (s < 10 ? '0' : '') + s;
}
function saveProg() {
  setStat(S.paper.id, { answers: S.answers, done: S.finished ? 1 : 0 });
}

function typeTag(q) {
  if (q.t === 'J') return '<span class="tag gray">判断题</span>';
  if (q.t === 'L') return '<span class="tag">听辨题</span>';
  return '<span class="tag w">选择题</span>';
}
function audioLabel(q) {
  if (!q.au) return '';
  const map = { melody: '旋律听辨', timbre: '音色听辨', rhythm: '节奏听辨', cmp: '对比听辨', interval: '音程听辨', chord: '和弦听辨' };
  return map[q.au.k] || '听辨';
}

function renderQ() {
  const p = S.paper, i = S.idx, q = p.qs[i];
  const isL = q.t === 'L';
  $('#qnav').innerHTML = p.qs.map(function (_, k) {
    let cls = 'qdot' + (k === i ? ' cur' : '');
    let mark = '';
    if (S.answers[k] != null) {
      cls += ' done';
      if (S.mode === 'practice') {
        const ok = S.answers[k] === p.qs[k].an;
        cls += ok ? ' ok' : ' no';
        mark = ok ? '<i>✔</i>' : '<i>✘</i>';
      }
    }
    return '<button class="' + cls + '" data-k="' + k + '">' + (k + 1) + mark + '</button>';
  }).join('');
  $$('#qnav .qdot').forEach(function (b) { b.onclick = function () { S.idx = +b.dataset.k; renderQ(); }; });

  $('#qprog').textContent = '第 ' + (i + 1) + ' / ' + p.qs.length + ' 题';
  $('#qpaper').textContent = p.name;

  let html = '<div class="qwrap card pad">' +
    '<div class="qhead">' + typeTag(q) + '<span class="muted">' + (isL ? audioLabel(q) : (q.t === 'J' ? '判断正误' : '音乐常识')) +
    ' · ' + SCORE_PER + ' 分</span></div>' +
    '<div class="qstem">' + esc(q.st) + '</div>';

  if (isL) {
    const songName = q.au.k === 'melody' && MELODY[q.au.id] ? MELODY[q.au.id].n : '';
    html += '<div class="player"><div class="player-row">' +
      '<button class="playbtn" id="play">▶</button>' +
      '<div class="playinfo"><div class="tt" id="ptt">' + (q.au.k === 'melody' ? '播放旋律片段' : (q.au.k === 'cmp' ? '播放两段对比' : '播放音响（可重复听）')) + '</div>' +
      '<div class="ss" id="pss">' + (songName ? '曲目待识别 · ' : '') + '建议先听 2 遍再作答</div></div></div>' +
      '<div class="pwave" id="pwave">' + new Array(28).fill('<i></i>').join('') + '</div>' +
      '<div class="playsub">' +
      '<button class="minibtn" id="replay">再听一遍</button>' +
      '<span class="badge-audio" id="badge">合成音</span>' +
      (songName ? '<button class="minibtn" id="hint">💡 看提示</button>' : '') +
      '<span class="muted" id="playn" style="margin-left:auto;font-size:12px"></span>' +
      '</div><div id="hintd" class="muted hidden" style="margin-top:8px"></div></div>';
  }

  html += '<div class="opts" id="opts">' + q.op.map(function (o, k) {
    let cls = 'opt';
    if (S.answers[i] === k) cls += ' sel';
    if (S.mode === 'practice' && S.answers[i] != null) {
      if (k === q.an) cls += ' right';
      else if (k === S.answers[i]) cls += ' wrong';
    }
    const letter = ['A', 'B', 'C', 'D'][k];
    return '<button class="' + cls + '" data-k="' + k + '"' + (S.mode === 'practice' && S.answers[i] != null ? ' disabled' : '') +
      '><span class="k">' + letter + '</span><span class="v">' + esc(letter + '. ' + o) + '</span></button>';
  }).join('') + '</div>';

  if (S.mode === 'practice' && S.answers[i] != null) {
    const ok = S.answers[i] === q.an;
    html += '<div class="fb ' + (ok ? 'ok' : 'no') + '"><b>' + (ok ? '✔ 回答正确' : '✘ 回答错误') + '</b>' +
      '正确答案：' + esc(['A', 'B', 'C', 'D'][q.an] + '. ' + q.op[q.an]) +
      '<div style="margin-top:6px">' + esc(q.ex) + '</div>' +
      '<div class="src">教材出处：' + esc(q.src) + '</div></div>';
  }
  html += '</div>';

  html += '<div class="exam-foot">' +
    '<button class="nbtn" id="prev"' + (i === 0 ? ' disabled' : '') + '>上一题</button>' +
    (i === p.qs.length - 1
      ? '<button class="nbtn main" id="submit">交卷</button>'
      : '<button class="nbtn main" id="next">下一题</button>') +
    '</div>';

  $('#qbody').innerHTML = html;
  $$('#opts .opt').forEach(function (b) { b.onclick = function () { pick(+b.dataset.k); }; });
  const pv = $('#prev'); if (pv) pv.onclick = function () { if (S.idx > 0) { S.idx--; renderQ(); } };
  const nx = $('#next'); if (nx) nx.onclick = function () { if (S.idx < S.paper.qs.length - 1) { S.idx++; renderQ(); } };
  const sb = $('#submit'); if (sb) sb.onclick = submit;

  if (isL) {
    $('#play').onclick = doPlay;
    $('#replay').onclick = doPlay;
    const hint = $('#hint');
    if (hint) hint.onclick = function () {
      const d = $('#hintd');
      d.classList.toggle('hidden');
      const M = MELODY[q.au.id];
      d.innerHTML = M ? '💡 提示：' + esc(M.n) + (M.l ? ' —— 首句“' + esc(M.l) + '”' : '') + '（教材：' + esc(BOOKS[M.b]) + '）' : '该题型无文字提示';
    };
    const songName2 = q.au.k === 'melody' && MELODY[q.au.id] ? MELODY[q.au.id].n : '';
    if (songName2) {
      const badge = $('#badge');
      if (Audio.has(songName2)) { badge.textContent = '真实音频'; badge.classList.add('real'); }
      else {
        Audio.probe(songName2, function (ok) {
          const b = $('#badge'); if (!b) return;
          if (ok) { b.textContent = '真实音频'; b.classList.add('real'); }
        });
      }
    }
    updatePlayN();
  }
}

function updatePlayN() {
  const el = $('#playn'); if (!el) return;
  if (S.mode === 'exam') el.textContent = '考试模式：限听 3 遍（已听 ' + (S.plays[S.idx] || 0) + '）';
  else el.textContent = '练习模式：可反复聆听';
}

function doPlay() {
  const q = S.paper.qs[S.idx];
  if (S.mode === 'exam') {
    const n = S.plays[S.idx] || 0;
    if (n >= 3) { toast('考试模式本题最多听 3 遍'); return; }
    S.plays[S.idx] = n + 1;
    updatePlayN();
  }
  const btn = $('#play'), wave = $('#pwave'), badge = $('#badge');
  Player.stop();
  if (btn) { btn.classList.add('playing'); btn.textContent = '❚❚'; }
  if (wave) wave.classList.add('on');
  const dur = Player.play(q.au, {
    onStart: function (kind) {
      if (badge) {
        badge.textContent = kind === 'real' ? '真实音频' : '合成音';
        badge.classList.toggle('real', kind === 'real');
      }
    },
    onTick: function (p) {
      const bars = wave ? wave.children : [];
      for (let i = 0; i < bars.length; i++) {
        const h = 5 + Math.abs(Math.sin((i + 1) * 0.9 + p * 22)) * (p < 1 ? 15 : 0);
        bars[i].style.height = h.toFixed(1) + 'px';
      }
    },
    onEnd: function () {
      if (btn) { btn.classList.remove('playing'); btn.textContent = '▶'; }
      if (wave) { wave.classList.remove('on'); for (let i = 0; i < wave.children.length; i++) wave.children[i].style.height = '5px'; }
    }
  });
}

function pick(k) {
  const i = S.idx;
  if (S.finished) return;
  S.answers[i] = k;
  saveProg();
  if (S.mode === 'practice') { renderQ(); }
  else {
    $$('#opts .opt').forEach(function (b) {
      b.classList.remove('sel');
      if (+b.dataset.k === k) b.classList.add('sel');
    });
    renderQNavOnly();
  }
}
function renderQNavOnly() {
  const p = S.paper;
  $$('#qnav .qdot').forEach(function (b) {
    const k = +b.dataset.k;
    b.classList.toggle('done', S.answers[k] != null);
    b.classList.toggle('cur', k === S.idx);
  });
}

function submit() {
  if (S.finished) return;
  clearInterval(S.tick);
  Player.stop();
  S.finished = true;
  const p = S.paper;
  let score = 0;
  p.qs.forEach(function (q, i) { if (S.answers[i] === q.an) score += SCORE_PER; });
  const used = Math.round((Date.now() - S.t0) / 1000);
  const st = paperStat(p.id);
  setStat(p.id, { answers: S.answers, done: 1, best: Math.max(st.best || 0, score), times: (st.times || 0) + 1 });

  /* 错题入册 */
  const wb = load(K.wrong, []);
  p.qs.forEach(function (q, i) {
    if (S.answers[i] !== null && S.answers[i] !== q.an) {
      const key = p.id + '#' + i;
      if (!wb.some(function (w) { return w.key === key; })) {
        wb.push({ key: key, pid: p.id, pname: p.name, qi: i, q: q });
      }
    }
  });
  save(K.wrong, wb);
  /* 上报答题流水（教师端看板数据源） */
  if (window.Records) Records.addPaper(p, S.answers, score, used);
  renderResult(score, used);
  go('result');
}

function renderResult(score, used) {
  const p = S.paper, full = p.qs.length * SCORE_PER;
  const right = p.qs.filter(function (q, i) { return S.answers[i] === q.an; }).length;
  const wrongN = p.qs.length - right;
  let comment = score >= 27 ? '优秀！继续保持' : score >= 22 ? '良好，错题要复盘' : score >= 16 ? '及格边缘，重点补弱' : '需要系统回看教材';
  $('#result').innerHTML =
    '<div class="score-hero"><div class="score-ring"><span class="score-num">' + score + '</span><small> / ' + full + ' 分</small></div>' +
    '<div style="margin-top:6px;font-size:13px;opacity:.92">' + esc(p.name) + ' · ' + comment + '</div></div>' +
    '<div class="kpis"><div class="kpi"><b>' + right + ' / ' + p.qs.length + '</b><span>答对题数</span></div>' +
    '<div class="kpi"><b>' + Math.round(right / p.qs.length * 100) + '%</b><span>正确率</span></div>' +
    '<div class="kpi"><b>' + fmt(used) + '</b><span>用时</span></div></div>' +
    '<h2 class="sec">逐题解析</h2>' +
    p.qs.map(function (q, i) {
      const ok = S.answers[i] === q.an;
      const my = S.answers[i] == null ? '未作答' : ['A', 'B', 'C', 'D'][S.answers[i]] + '. ' + q.op[S.answers[i]];
      const cor = ['A', 'B', 'C', 'D'][q.an] + '. ' + q.op[q.an];
      return '<div class="rev"><div class="rev-h"><span class="rev-ic ' + (ok ? 'ok' : 'no') + '">' + (i + 1) + '</span>' +
        '<span>' + esc(q.st) + '</span></div>' +
        '<div class="rev-body"><div class="line">你的答案：<b style="color:' + (ok ? 'var(--ok)' : 'var(--err)') + '">' + esc(my) + '</b></div>' +
        '<div class="line">正确答案：<b>' + esc(cor) + '</b></div>' +
        '<div class="ana">' + esc(q.ex) + '<div class="muted" style="margin-top:5px">教材出处：' + esc(q.src) + '</div></div></div></div>';
    }).join('') +
    '<div class="exam-foot"><button class="nbtn" id="r-home">返回试卷列表</button>' +
    '<button class="nbtn main" id="r-again">再做一次</button></div>' +
    (wrongN ? '<div class="muted" style="text-align:center;margin-top:10px">' + wrongN + ' 道错题已自动加入错题本</div>' : '');
  $('#r-home').onclick = function () { renderHome(); go('home'); };
  $('#r-again').onclick = function () { setStat(p.id, { answers: null, done: 0 }); startPaper(p.id); };
}

/* ---------------- 弹窗 ---------------- */
function modal(title, inner, onMount) {
  closeModal();
  const m = document.createElement('div');
  m.className = 'mask'; m.id = 'mask';
  m.innerHTML = '<div class="modal"><div class="modal-h"><h3>' + esc(title) + '</h3><button class="x" id="mx">✕</button></div><div class="modal-b" id="mb">' + inner + '</div></div>';
  m.onclick = function (e) { if (e.target === m) closeModal(); };
  document.body.appendChild(m);
  $('#mx').onclick = closeModal;
  if (onMount) onMount($('#mb'));
}
function closeModal() { const m = $('#mask'); if (m) m.remove(); }

/* ---- 知识速查 ---- */
function openKnowledge() {
  const inner = '<input class="search" id="ksearch" placeholder="搜索知识点，如：二胡 / 京剧 / 3/4 / 渐慢">' +
    '<div id="klist">' + KNOWLEDGE.map(function (g, gi) {
      return '<div class="kgroup" data-g="' + gi + '"><div class="kg-h" data-t="' + gi + '"><span>' + esc(g.g) + '</span><span class="ar">›</span></div>' +
        '<div class="kg-b" data-b="' + gi + '">' + g.items.map(function (it) {
          return '<div><b>' + esc(it.k) + '</b>：' + esc(it.v) + '</div>';
        }).join('') + '</div></div>';
    }).join('') + '</div>';
  modal('音乐知识速查（五册教材汇总）', inner, function (root) {
    $$('[data-t]', root).forEach(function (h) {
      h.onclick = function () {
        const b = root.querySelector('[data-b="' + h.dataset.t + '"]');
        b.classList.toggle('open'); h.classList.toggle('open');
      };
    });
    root.querySelector('#ksearch').oninput = function () {
      const kw = this.value.trim();
      $$('.kgroup', root).forEach(function (g) {
        if (!kw) { g.style.display = ''; return; }
        g.style.display = g.textContent.indexOf(kw) >= 0 ? '' : 'none';
      });
      if (kw) $$('.kg-b', root).forEach(function (b) {
        b.classList.toggle('open', b.textContent.indexOf(kw) >= 0);
        const h = b.parentNode.querySelector('.kg-h');
        h.classList.toggle('open', b.classList.contains('open'));
      });
    };
  });
}

/* ---- 错题本 ---- */
function openWrong() {
  const wb = load(K.wrong, []);
  if (!wb.length) { modal('错题本', '<div class="empty">还没有错题。<br>去做几套题，错题会自动收集到这里。</div>'); return; }
  const inner = '<div class="muted" style="margin-bottom:10px">共 ' + wb.length + ' 道错题。点击下方按钮可单题重做或查看解析。</div>' +
    wb.map(function (w, i) {
      return '<div class="rev"><div class="rev-h"><span class="rev-ic no">' + (i + 1) + '</span><span>' + esc(w.q.st) + '</span></div>' +
        '<div class="rev-body"><span class="pill">' + esc(w.pname) + ' 第 ' + (w.qi + 1) + ' 题</span> ' +
        '<span class="pill">' + (w.q.t === 'L' ? '听辨' : w.q.t === 'J' ? '判断' : '选择') + '</span>' +
        '<div class="ana hidden" data-a="' + i + '">' + esc(w.q.ex) + '<div class="muted" style="margin-top:5px">教材出处：' + esc(w.q.src) + '</div></div>' +
        '<div style="margin-top:8px;display:flex;gap:8px"><button class="minibtn" data-show="' + i + '">查看解析</button>' +
        '<button class="minibtn" data-redo="' + i + '">单题重做</button>' +
        '<button class="minibtn" data-del="' + i + '">移出错题本</button></div></div></div>';
    }).join('') +
    '<div class="exam-foot"><button class="nbtn" id="wb-clear">清空错题本</button>' +
    '<button class="nbtn main" id="wb-all">全部重做</button></div>';
  modal('错题本', inner, function (root) {
    $$('[data-show]', root).forEach(function (b) {
      b.onclick = function () { root.querySelector('[data-a="' + b.dataset.show + '"]').classList.toggle('hidden'); };
    });
    $$('[data-del]', root).forEach(function (b) {
      b.onclick = function () {
        const wb2 = load(K.wrong, []); wb2.splice(+b.dataset.del, 1); save(K.wrong, wb2); closeModal(); openWrong(); toast('已移出');
      };
    });
    $$('[data-redo]', root).forEach(function (b) {
      b.onclick = function () { closeModal(); redoOne(+b.dataset.redo); };
    });
    root.querySelector('#wb-clear').onclick = function () { save(K.wrong, []); closeModal(); renderHome(); toast('错题本已清空'); };
    root.querySelector('#wb-all').onclick = function () { closeModal(); redoAll(); };
  });
}
function redoOne(i) {
  const wb = load(K.wrong, []); const w = wb[i]; if (!w) return;
  const fake = { id: 'WRONG', name: '错题重做', desc: '单题', level: '错题重做', qs: [w.q] };
  PAPERS_WRONG = fake;
  S.paper = fake; S.idx = 0; S.finished = false; S.plays = {};
  S.answers = [null]; S.locked = [false]; S.t0 = Date.now();
  clearInterval(S.tick);
  $('#timer').textContent = '—';
  go('exam'); renderQ();
}
function redoAll() {
  const wb = load(K.wrong, []);
  if (!wb.length) return;
  const fake = { id: 'WRONG_ALL', name: '错题重做（全部）', desc: wb.length + ' 题', level: '错题重做', qs: wb.map(function (w) { return w.q; }) };
  S.paper = fake; S.idx = 0; S.finished = false; S.plays = {};
  S.answers = new Array(fake.qs.length).fill(null); S.t0 = Date.now();
  clearInterval(S.tick);
  $('#timer').textContent = '—';
  go('exam'); renderQ();
}
let PAPERS_WRONG = null;

/* ---- 音频管理 ---- */
function openAudio() {
  const need = Object.keys(MELODY).map(function (id) { return MELODY[id].n; });
  const inner =
    '<div class="muted" style="margin-bottom:12px">' +
    '把音频文件放进本 HTML <b>同目录下的 audio 文件夹</b>（可再按册分子文件夹），文件名包含曲名即可自动匹配；' +
    '也可以直接把文件拖到下面，或点按钮选择。匹配成功后，听辨题会自动改用真实音频。' +
    '</div>' +
    '<div class="drop" id="drop">把音频文件拖到这里（支持多选 / 整个文件夹）</div>' +
    '<div style="display:flex;gap:8px;margin:12px 0;flex-wrap:wrap">' +
    '<button class="minibtn" id="a-file">选择音频文件</button>' +
    '<button class="minibtn" id="a-dir">选择整个文件夹</button>' +
    '<button class="minibtn" id="a-probe">自动探测 audio 目录</button>' +
    '<button class="minibtn" id="a-clear">清空本地音频</button>' +
    '<input type="file" id="fi" multiple accept="audio/*" class="hidden">' +
    '<input type="file" id="di" webkitdirectory multiple class="hidden">' +
    '</div>' +
    '<div class="muted" id="a-sum" style="margin-bottom:8px"></div>' +
    '<div id="a-list"></div>' +
    '<div class="muted" style="margin-top:14px;font-size:12px">提示：合成音仅用于示意，音色与真实录音有差距。' +
    '若某首曲子显示为“合成音”，说明文件名未能匹配——把文件名改成教材曲目名（如“二泉映月.mp3”）后重新导入即可。</div>';
  modal('音频管理', inner, function (root) {
    function refresh() {
      const matched = need.filter(function (n) { return Audio.has(n); }).length;
      root.querySelector('#a-sum').innerHTML = '听辨题涉及曲目：<b>' + matched + ' / ' + need.length + '</b> 已接入真实音频' +
        (Audio.unmatched.length ? '　·　未识别文件 ' + Audio.unmatched.length + ' 个' : '');
      root.querySelector('#a-list').innerHTML = need.map(function (n) {
        const ok = Audio.has(n);
        const M = Object.keys(MELODY).filter(function (id) { return MELODY[id].n === n; })[0];
        return '<div class="am-item"><span class="tag ' + (ok ? 'g' : 'gray') + '">' + (ok ? '真实音频' : '合成音') + '</span>' +
          '<div class="am-name">' + esc(n) + '<small>' + esc(BOOKS[MELODY[M].b]) + (MELODY[M].l ? ' · ' + esc(MELODY[M].l) : '') + '</small></div></div>';
      }).join('') +
        (Audio.unmatched.length ? '<div class="am-item" style="margin-top:10px;display:block"><b>未识别的文件</b>' +
          '<div class="muted">' + Audio.unmatched.map(esc).join('、') + '</div></div>' : '');
    }
    refresh();
    const dz = root.querySelector('#drop');
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); });
    });
    dz.addEventListener('drop', function (e) {
      const r = Audio.ingest(e.dataTransfer.files);
      toast('成功匹配 ' + r.ok.length + ' 个' + (r.fail.length ? '，' + r.fail.length + ' 个未识别' : ''));
      refresh();
    });
    root.querySelector('#a-file').onclick = function () { root.querySelector('#fi').click(); };
    root.querySelector('#a-dir').onclick = function () { root.querySelector('#di').click(); };
    root.querySelector('#fi').onchange = function (e) {
      const r = Audio.ingest(e.target.files);
      toast('成功匹配 ' + r.ok.length + ' 个' + (r.fail.length ? '，' + r.fail.length + ' 个未识别' : ''));
      refresh();
    };
    root.querySelector('#di').onchange = function (e) {
      const r = Audio.ingest(e.target.files);
      toast('成功匹配 ' + r.ok.length + ' 个' + (r.fail.length ? '，' + r.fail.length + ' 个未识别' : ''));
      refresh();
    };
    root.querySelector('#a-probe').onclick = function () {
      let n = 0, done = 0;
      toast('正在探测 audio 目录…');
      need.forEach(function (name) {
        if (Audio.has(name)) { done++; return; }
        Audio.probe(name, function (ok) {
          done++; if (ok) n++;
          if (done >= need.length) { toast('探测完成，新增 ' + n + ' 首真实音频'); refresh(); }
        });
      });
    };
    root.querySelector('#a-clear').onclick = function () { Audio.clear(); refresh(); toast('已清空'); };
  });
}

/* ---------------- 初始化 ---------------- */
document.addEventListener('DOMContentLoaded', function () {
  $('#mode-practice').onclick = function () { S.mode = 'practice'; save(K.mode, 'practice'); renderHome(); if (S.view === 'exam') renderQ(); };
  $('#mode-exam').onclick = function () { S.mode = 'exam'; save(K.mode, 'exam'); renderHome(); if (S.view === 'exam') renderQ(); };
  $('#btn-know').onclick = openKnowledge;
  $('#btn-wrong').onclick = openWrong;
  $('#btn-audio').onclick = openAudio;
  $('#btn-home').onclick = function () {
    Player.stop(); clearInterval(S.tick);
    if (window.ROLE === 'teacher' && window.Dash) { Dash.render(); go('teach'); return; }
    if (!window.CUR && window.Portal) { Portal.renderGate(); go('gate'); return; }
    renderHome(); if (window.Prac) Prac.renderEntry(); go('home');
  };
  document.addEventListener('keydown', function (e) {
    if (S.view !== 'exam' || $('#mask')) return;
    if (e.key === 'ArrowRight' && $('#next')) $('#next').click();
    if (e.key === 'ArrowLeft' && $('#prev')) $('#prev').click();
    if (/^[1-4]$/.test(e.key)) { const b = $$('#opts .opt')[+e.key - 1]; if (b && !b.disabled) b.click(); }
  });
  Audio.restore().then(function (n) { if (n) toast('已恢复 ' + n + ' 首本地音频'); });
  if (window.Portal) { Portal.boot(); return; }   /* 新版：走学生/教师入口 */
  renderHome();
});
