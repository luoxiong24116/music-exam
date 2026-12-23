/* ============================================================================
   模拟卷在线编辑器（教师端）
   - 载入本地 PAPERS2 作为底稿，云端 papers 表覆盖已同步版本
   - 支持：卷面设置、音频段落增删改排序、题目增删改排序、答案/解析/双空/图片
   - 同步：整卷 upsert 到云端 papers，学生端优先读取云端版本
   - 导出：JSON 备份 / 打印为 PDF
   ========================================================================== */
(function () {
  if (typeof window === 'undefined') return;

  var ED = {
    papers: [],      /* 工作副本（深拷贝） */
    cur: '',         /* 当前编辑的 pid */
    dirty: false,    /* 是否有未同步改动 */
    cloudMeta: {}    /* pid -> updated_at */
  };
  var LS_KEY = 'mzzk_paper_editor_draft';

  function deep(x) { return JSON.parse(JSON.stringify(x)); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(id) { return document.getElementById(id); }
  function toast(m) {
    var t = $('pe-toast'); if (!t) return;
    t.textContent = m; t.className = 'pe-toast show';
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.className = 'pe-toast'; }, 2600);
  }
  function markDirty() {
    ED.dirty = true;
    var b = $('pe-sync'); if (b) { b.textContent = '同步到网站 ●'; b.classList.add('dirty'); }
    try { localStorage.setItem(LS_KEY, JSON.stringify(ED.papers)); } catch (e) {}
  }
  function clearDirty() {
    ED.dirty = false;
    var b = $('pe-sync'); if (b) { b.textContent = '同步到网站'; b.classList.remove('dirty'); }
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
  }
  function curPaper() { return ED.papers.filter(function (p) { return p.id === ED.cur; })[0] || null; }

  /* ---------- 载入：本地底稿 + 云端覆盖 + 本地未同步草稿 ---------- */
  var booted = false;
  function boot() {
    if (booted) return ED.papers;
    booted = true;
    var base = (typeof PAPERS2 !== 'undefined' && PAPERS2) ? deep(PAPERS2) : [];
    ED.papers = base;
    /* 本地未同步草稿优先（刷新不丢改动） */
    try {
      var draft = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (Array.isArray(draft) && draft.length) {
        /* 旧草稿可能缺本地底稿里新增的卷（如 M13~M17 七上/七下…模拟卷），补进来 */
        var have = {};
        draft.forEach(function (p) { if (p && p.id) have[p.id] = 1; });
        base.forEach(function (p) { if (p && p.id && !have[p.id]) draft.push(deep(p)); });
        ED.papers = draft; ED.dirty = true;
      }
    } catch (e) {}
    ED.cur = ED.papers.length ? ED.papers[0].id : '';
    return ED.papers;
  }
  function init() {
    boot();
    renderAll();
    loadCloud();
  }
  function loadCloud() {
    if (!(window.DB && DB.ok && DB.ok())) return;
    DB.papers().then(function (rows) {
      (rows || []).forEach(function (r) {
        if (!r || !r.pid) return;
        ED.cloudMeta[r.pid] = r.updated_at;
        var data = r.data;
        if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { return; } }
        if (!data || !data.id) return;
        /* 未同步草稿优先：若本地该卷有未同步改动，不覆盖 */
        if (ED.dirty) {
          var draft = null;
          try { draft = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) {}
          if (draft && draft.some(function (p) { return p.id === r.pid; })) return;
        }
        var i = ED.papers.findIndex(function (p) { return p.id === r.pid; });
        if (i >= 0) ED.papers[i] = data; else ED.papers.push(data);
      });
      renderAll();
    }).catch(function () {});
  }

  /* ---------- 渲染 ---------- */
  function renderAll() {
    renderList();
    renderEditor();
  }
  function renderList() {
    var box = $('pe-list'); if (!box) return;
    box.innerHTML = ED.papers.map(function (p, i) {
      var n = p.passages ? p.passages.reduce(function (a, g) { return a + (g.qs ? g.qs.length : 0); }, 0) : 0;
      var sync = ED.cloudMeta[p.id] ? '<span class="pe-tag ok">已同步</span>' : '<span class="pe-tag">本地</span>';
      return '<button class="pe-item ' + (p.id === ED.cur ? 'on' : '') + '" data-pid="' + esc(p.id) + '">' +
        '<b>' + esc(p.title || ('模拟卷 ' + (i + 1))) + '</b>' +
        '<span class="pe-meta">' + (p.passages ? p.passages.filter(function (g) { return g.au; }).length : 0) + ' 段音频 · ' + n + ' 小题 · ' + (p.limitMin || 25) + ' 分钟 ' + sync + '</span>' +
        '</button>';
    }).join('') + '<button class="pe-add" id="pe-add-paper">+ 新增空白卷</button>';
    box.querySelectorAll('.pe-item').forEach(function (b) {
      b.onclick = function () { ED.cur = b.getAttribute('data-pid'); renderAll(); };
    });
    $('pe-add-paper').onclick = addPaper;
  }

  function renderEditor() {
    var wrap = $('pe-editor'); if (!wrap) return;
    var p = curPaper();
    if (!p) { wrap.innerHTML = '<p class="muted">请先在左侧选择或新增一套模拟卷。</p>'; return; }
    var h = '';
    /* 卷面设置 */
    h += '<div class="pe-sec"><div class="pe-sec-h">卷面设置</div>' +
      '<div class="pe-fields">' +
      fld('卷标题', 'text', 'title', p.title) +
      fld('卷说明', 'text', 'desc', p.desc) +
      fld('满分', 'number', 'totalScore', p.totalScore) +
      fld('限时(分钟)', 'number', 'limitMin', p.limitMin) +
      fld('卷ID', 'text', 'id', p.id) +
      '</div></div>';
    /* 音频段落 */
    h += '<div class="pe-sec"><div class="pe-sec-h">音频段落（' + (p.passages || []).length + '）</div>';
    (p.passages || []).forEach(function (g, gi) {
      h += '<div class="pe-pass"><div class="pe-pass-h">' +
        '<b>第 ' + (gi + 1) + ' 段 · ' + esc(g.song || g.gid || '') + '</b>' +
        '<span class="pe-btns">' +
        pb('↑', 'pup', gi, gi > 0) + pb('↓', 'pdown', gi, gi < p.passages.length - 1) +
        pb('删除段落', 'pdel', gi) + '</span></div>' +
        '<div class="pe-fields">' +
        fld('曲目名', 'text', 'p_song', g.song, 'p', gi) +
        fld('音频路径', 'text', 'p_file', g.au && g.au.file, 'p', gi, 1) +
        fld('片段标签', 'text', 'p_label', g.au && g.au.label, 'p', gi) +
        fld('题组ID', 'text', 'p_gid', g.gid, 'p', gi) +
        '</div><div class="pe-audio">' +
        (g.au && g.au.file ? '<audio controls preload="none" src="' + esc(encodeURI(g.au.file)) + '"></audio>' : '<span class="tiny">未设置音频路径</span>') +
        '</div>';
      /* 题目 */
      h += '<div class="pe-qs">';
      (g.qs || []).forEach(function (q, qi) {
        h += renderQ(q, gi, qi, (g.qs || []).length);
      });
      h += '<button class="pe-qadd" data-act="qadd" data-gi="' + gi + '">+ 添加小题</button></div></div>';
    });
    h += '<button class="pe-passadd" id="pe-add-pass">+ 添加音频段落</button></div>';
    wrap.innerHTML = h;
    bindEditor(p);
  }

  function fld(label, type, key, val, scope, gi, wide) {
    return '<label class="pe-f ' + (wide ? 'wide' : '') + '"><span>' + esc(label) + '</span>' +
      '<input type="' + type + '" data-key="' + key + '"' +
      (scope ? ' data-scope="' + scope + '" data-gi="' + gi + '"' : '') +
      ' value="' + esc(val) + '"></label>';
  }
  function pb(txt, act, gi, dis) {
    return '<button class="pe-mini" data-act="' + act + '" data-gi="' + gi + '"' + (dis ? ' disabled' : '') + '>' + txt + '</button>';
  }
  function renderQ(q, gi, qi, total) {
    var dual = q.dual ? '<div class="pe-dual"><b>第二空</b> ' +
      optsHtml(q.dual.op, q.dual.an, 'dual', gi, qi) + '</div>' : '';
    return '<div class="pe-q"><div class="pe-q-h">' +
      '<b>小题 ' + (qi + 1) + '</b><span class="tiny">' + esc(q.kp || '') + '</span>' +
      '<span class="pe-btns">' + pb('↑', 'qup', gi + '_' + qi, qi === 0) +
      pb('↓', 'qdown', gi + '_' + qi, qi === total - 1) +
      pb('删除', 'qdel', gi + '_' + qi) + '</span></div>' +
      '<label class="pe-f wide"><span>题干</span><textarea data-key="q_text" data-gi="' + gi + '" data-qi="' + qi + '">' + esc(q.q) + '</textarea></label>' +
      '<div class="pe-qrow"><label class="pe-f"><span>知识点</span><input data-key="q_kp" data-gi="' + gi + '" data-qi="' + qi + '" value="' + esc(q.kp) + '"></label>' +
      '<label class="pe-f"><span>难度(1-3)</span><input type="number" min="1" max="3" data-key="q_lv" data-gi="' + gi + '" data-qi="' + qi + '" value="' + esc(q.lv || 1) + '"></label>' +
      '<label class="pe-f"><span>正确答案(序号)</span><input type="number" min="0" data-key="q_an" data-gi="' + gi + '" data-qi="' + qi + '" value="' + esc(q.an) + '"></label></div>' +
      '<div class="pe-opts">' + optsHtml(q.op, q.an, 'op', gi, qi) + '</div>' +
      '<label class="pe-f wide"><span>解析</span><textarea data-key="q_ex" data-gi="' + gi + '" data-qi="' + qi + '">' + esc(q.ex) + '</textarea></label>' +
      '<label class="pe-f wide"><span>图片路径(每题一张，逗号分隔；留空为纯文字题)</span>' +
      '<input data-key="q_imgs" data-gi="' + gi + '" data-qi="' + qi + '" value="' + esc((q.imgs || []).join(',')) + '"></label>' +
      '<button class="pe-mini ' + (dual ? 'on' : '') + '" data-act="dual" data-gi="' + gi + '_' + qi + '">' + (dual ? '移除第二空' : '+ 添加第二空') + '</button>' +
      dual + '</div>';
  }
  function optsHtml(op, an, kind, gi, qi) {
    return (op || []).map(function (o, i) {
      return '<div class="pe-opt' + (i === an ? ' on' : '') + '"><span>' + 'ABCD'[i] + '</span>' +
        '<input data-key="' + kind + '_' + i + '" data-gi="' + gi + '" data-qi="' + qi + '" value="' + esc(o) + '"></div>';
    }).join('');
  }

  /* ---------- 事件绑定（按 data-key / data-act 委托） ---------- */
  function bindEditor(p) {
    var wrap = $('pe-editor');
    wrap.oninput = function (e) {
      var el = e.target, k = el.getAttribute('data-key'); if (!k) return;
      var gi = el.getAttribute('data-gi'), qi = el.getAttribute('data-qi');
      if (k === 'title' || k === 'desc' || k === 'id' || k === 'totalScore' || k === 'limitMin') {
        p[k] = (k === 'totalScore' || k === 'limitMin') ? (parseInt(el.value, 10) || 0) : el.value;
        if (k === 'title' || k === 'id') renderList();
      } else if (k.indexOf('p_') === 0 && gi != null) {
        var g = p.passages[+gi]; if (!g) return;
        var f = k.slice(2);
        if (f === 'file' || f === 'label') { g.au = g.au || {}; g.au[f === 'file' ? 'file' : 'label'] = el.value; }
        else if (f === 'song') { g.song = el.value; if (g.au) g.au.song = el.value; }
        else g[f] = el.value;
      } else if (gi != null && qi != null) {
        var q = (p.passages[+gi] && p.passages[+gi].qs[+qi]); if (!q) return;
        if (k === 'q_text') q.q = el.value;
        else if (k === 'q_ex') q.ex = el.value;
        else if (k === 'q_kp') q.kp = el.value;
        else if (k === 'q_lv') q.lv = parseInt(el.value, 10) || 1;
        else if (k === 'q_an') q.an = parseInt(el.value, 10) || 0;
        else if (k === 'q_imgs') q.imgs = el.value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
        else if (k.indexOf('op_') === 0) q.op[+k.slice(3)] = el.value;
        else if (k.indexOf('dual_') === 0) { q.dual = q.dual || { op: [], an: 0 }; q.dual.op[+k.slice(5)] = el.value; }
        /* 正确项高亮即时更新 */
        if (k === 'q_an' || k.indexOf('op_') === 0) {
          var box = el.closest('.pe-q'); if (box) {
            box.querySelectorAll('.pe-opt').forEach(function (o, i) { o.classList.toggle('on', i === q.an); });
          }
        }
      }
      markDirty();
    };
    wrap.onclick = function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.getAttribute('data-act'), raw = b.getAttribute('data-gi') || '';
      var parts = raw.split('_'), gi = +parts[0], qi = +parts[1];
      if (act === 'pup' || act === 'pdown') {
        var j = act === 'pup' ? gi - 1 : gi + 1;
        if (j < 0 || j >= p.passages.length) return;
        var t = p.passages[gi]; p.passages[gi] = p.passages[j]; p.passages[j] = t;
      } else if (act === 'pdel') {
        if (!confirm('删除该音频段落及其全部小题？')) return;
        p.passages.splice(gi, 1);
      } else if (act === 'qup' || act === 'qdown') {
        var qs = p.passages[gi].qs, k = act === 'qup' ? qi - 1 : qi + 1;
        if (k < 0 || k >= qs.length) return;
        var t2 = qs[qi]; qs[qi] = qs[k]; qs[k] = t2;
      } else if (act === 'qdel') {
        if (!confirm('删除该小题？')) return;
        p.passages[gi].qs.splice(qi, 1);
      } else if (act === 'dual') {
        var q = p.passages[gi].qs[qi];
        if (q.dual) delete q.dual; else q.dual = { op: ['选项A', '选项B', '选项C', '选项D'], an: 0 };
      } else if (act === 'qadd') {
        p.passages[gi].qs.push(newQ());
      }
      markDirty(); renderAll();
    };
    var ap = $('pe-add-pass');
    if (ap) ap.onclick = function () { p.passages.push(newPass()); markDirty(); renderAll(); };
  }

  function newQ() {
    return { q: '新小题', op: ['选项A', '选项B', '选项C', '选项D'], an: 0, ex: '', src: '', kp: '', lv: 1 };
  }
  function newPass() {
    return { gid: 'NEW' + Date.now().toString(36), au: { file: '', song: '', label: '主题片段' }, bk: '', song: '新曲目', qs: [newQ()] };
  }
  function addPaper() {
    var id = 'M' + (ED.papers.length + 1);
    while (ED.papers.some(function (p) { return p.id === id; })) id += 'x';
    ED.papers.push({ id: id, title: '音乐学业水平考试模拟卷（新）', desc: '', totalScore: 50, limitMin: 25, passages: [] });
    ED.cur = id; markDirty(); renderAll();
  }

  /* ---------- 同步 / 导出 ---------- */
  function sync() {
    var p = curPaper(); if (!p) return;
    if (!window.DB || !DB.ok()) { toast('云端不可用，无法同步'); return; }
    if (!p.id || !p.title) { toast('请先填写卷ID和卷标题'); return; }
    toast('正在同步「' + p.title + '」…');
    DB.savePaper(p).then(function (ok) {
      if (!ok) { toast('同步失败，请重试'); return; }
      ED.cloudMeta[p.id] = new Date().toISOString();
      clearDirty(); renderAll(); toast('已同步到网站：' + p.title);
    }).catch(function () { toast('同步失败，请检查网络'); });
  }
  function exportJson() {
    var p = curPaper(); if (!p) return;
    var blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = (p.id || 'paper') + '.json';
    a.click(); URL.revokeObjectURL(a.href);
  }
  function exportAll() {
    var blob = new Blob([JSON.stringify(ED.papers, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'papers_all.json';
    a.click(); URL.revokeObjectURL(a.href);
  }
  function printPaper() {
    var p = curPaper(); if (!p) return;
    var w = window.open('', '_blank'); if (!w) { toast('请允许弹出窗口'); return; }
    var h = '<meta charset="utf-8"><title>' + esc(p.title) + '</title>' +
      '<h2 style="text-align:center">' + esc(p.title) + '</h2>' +
      '<p style="text-align:center;font-size:13px">' + esc(p.desc) + ' · 满分 ' + p.totalScore + ' 分 · 限时 ' + p.limitMin + ' 分钟</p>';
    (p.passages || []).forEach(function (g, gi) {
      h += '<h3>' + (g.au ? ('第 ' + (gi + 1) + ' 段音频：' + esc(g.song || '')) : ('第 ' + (gi + 1) + ' 题（独立题）')) + '</h3>';
      (g.qs || []).forEach(function (q, qi) {
        h += '<p>' + (qi + 1) + '. ' + esc(q.q) + '</p><div style="margin-left:2em">' +
          (q.op || []).map(function (o, i) { return 'ABCD'[i] + '. ' + esc(o); }).join('　') + '</div>';
      });
    });
    w.document.write(h); w.document.close(); w.print();
  }

  /* ---------- 对外 ---------- */
  window.PaperEditor = {
    init: init, boot: boot, sync: sync, exportJson: exportJson, exportAll: exportAll, print: printPaper,
    getPapers: function () { boot(); return ED.papers; },
    _setPapers: function (ps) { ED.papers = deep(ps); ED.cur = ps[0] ? ps[0].id : ''; renderAll(); }
  };
})();
