/* ===========================================================
   教师端：学情数据看板
   数据来自本机 localStorage（同机作答即时可见）+ 学生导出的成绩包导入
   =========================================================== */
const Dash = {
  tab: 'stu',
  sel: null,      /* 当前查看的学生 sid */
  cls: '',        /* 班级筛选 */

  qText: function (qid) {
    if (/^(P\d+|WRONG[A-Z_]*|PRAC)#/.test(qid)) {
      const a = qid.split('#'), pid = a[0], i = +a[1];
      const p = (window.PAPERS || []).filter(function (x) { return x.id === pid; })[0];
      return p && p.qs[i] ? p.qs[i].st : qid;
    }
    const q = (window.QBANK || []).filter(function (x) { return x.id === qid; })[0];
    return q ? q.q : qid;
  },

  render: function () {
    const recs = Records.all(), stus = Students.all();
    const totalQ = recs.reduce(function (s, r) { return s + (r.cnt || 0); }, 0);
    const totalOk = recs.reduce(function (s, r) { return s + (r.right || 0); }, 0);
    const rate = totalQ ? Math.round(totalOk / totalQ * 100) : 0;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const act = recs.filter(function (r) { return r.ts >= today.getTime(); }).length;
    const paperN = recs.filter(function (r) { return r.kind === 'paper'; }).length;

    const actives = stus.filter(function (s) { return recs.some(function (r) { return r.sid === s.sid; }); });
    const avgRate = actives.length ? Math.round(actives.reduce(function (s, st) {
      const rs = recs.filter(function (r) { return r.sid === st.sid; });
      const n = rs.reduce(function (a, r) { return a + (r.cnt || 0); }, 0);
      const o = rs.reduce(function (a, r) { return a + (r.right || 0); }, 0);
      return s + (n ? o / n * 100 : 0);
    }, 0) / actives.length) : 0;

    $('#teach-body').innerHTML =
      '<div class="teach-head"><div><h2 style="margin:0">学情数据看板</h2>' +
      '<div class="pmeta">数据范围：本机答题记录' + (actives.length ? ' + 已导入的成绩包' : '') +
      '。学生换机器作答时，请在学生端「导出我的成绩包」，再在这里导入合并。</div></div>' +
      '<div class="teach-acts">' +
      '<button class="minibtn" id="t-import">导入成绩包</button>' +
      '<button class="minibtn" id="t-export">导出成绩包</button>' +
      '<button class="minibtn" id="t-csv">导出 CSV</button>' +
      '<button class="minibtn" id="t-audio">音频管理</button>' +
      '<button class="minibtn danger" id="t-clear">清空数据</button>' +
      '<input type="file" id="t-fi" accept=".json,application/json" class="hidden">' +
      '</div></div>' +
      '<div class="kpis">' +
      '<div class="kpi"><b>' + stus.length + '</b><span>建档学生</span></div>' +
      '<div class="kpi"><b>' + actives.length + '</b><span>有练习记录</span></div>' +
      '<div class="kpi"><b>' + totalQ + '</b><span>累计答题量</span></div>' +
      '<div class="kpi"><b>' + rate + '%</b><span>总正确率</span></div>' +
      '<div class="kpi"><b>' + avgRate + '%</b><span>人均正确率</span></div>' +
      '<div class="kpi"><b>' + paperN + '</b><span>模考卷完成次数</span></div>' +
      '<div class="kpi"><b>' + act + '</b><span>今日记录数</span></div>' +
      '</div>' +
      '<div class="tabs">' +
      [['stu', '学生明细'], ['kp', '知识点掌握度'], ['q', '题目分析'], ['stu2', '个人报告']]
        .map(function (t) { return '<button class="tb' + (Dash.tab === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('') +
      '</div><div id="teach-main"></div>';

    $$('#teach-body .tb').forEach(function (b) { b.onclick = function () { Dash.tab = b.dataset.t; Dash.render(); }; });
    $('#t-export').onclick = function () {
      dl(new Blob([JSON.stringify(Records.pack())], { type: 'application/json' }), '音乐成绩包-' + stamp() + '.json');
      toast('已导出成绩包');
    };
    $('#t-csv').onclick = function () { Dash.exportCSV(); };
    $('#t-audio').onclick = function () { Dash.audioPanel(); };
    $('#t-clear').onclick = function () {
      if (!confirm('确定清空全部学生档案与答题记录？此操作不可恢复，建议先导出成绩包备份。')) return;
      Records.clear(); lset(LS.stu, []); lset(LS.rec, []);
      Students.all().forEach(function (s) { localStorage.removeItem('mzzk_prac_v1::' + s.sid); localStorage.removeItem('mzzk_prog_v1::' + s.sid); });
      toast('已清空'); Dash.render();
    };
    $('#t-import').onclick = function () { $('#t-fi').click(); };
    $('#t-fi').onchange = function (e) {
      const f = e.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = function () {
        try { const n = Records.unpack(JSON.parse(rd.result)); toast('已合并 ' + n + ' 条记录'); Dash.render(); }
        catch (err) { alert('文件解析失败：' + err.message); }
      };
      rd.readAsText(f);
      e.target.value = '';
    };

    if (this.tab === 'stu') this.tabStu(recs, stus);
    else if (this.tab === 'kp') this.tabKp(recs);
    else if (this.tab === 'q') this.tabQ(recs);
    else this.tabPerson(recs, stus);
  },

  /* ---------------- 学生明细 ---------------- */
  tabStu: function (recs, stus) {
    if (!stus.length) { $('#teach-main').innerHTML = '<div class="card pad empty">还没有学生建档。学生在入口页填写姓名班级后开始答题，这里就会自动出现记录。</div>'; return; }
    const rows = stus.map(function (s) {
      const rs = recs.filter(function (r) { return r.sid === s.sid; });
      const n = rs.reduce(function (a, r) { return a + (r.cnt || 0); }, 0);
      const o = rs.reduce(function (a, r) { return a + (r.right || 0); }, 0);
      const rate = n ? Math.round(o / n * 100) : 0;
      const papers = rs.filter(function (r) { return r.kind === 'paper'; }).length;
      const last = rs.length ? Math.max.apply(null, rs.map(function (r) { return r.ts; })) : 0;
      return { s: s, n: n, o: o, rate: rate, papers: papers, last: last, times: rs.length };
    }).sort(function (a, b) { return b.n - a.n; });

    const classes = []; rows.forEach(function (r) { if (r.s.cls && classes.indexOf(r.s.cls) < 0) classes.push(r.s.cls); });
    const shown = this.cls ? rows.filter(function (r) { return r.s.cls === Dash.cls; }) : rows;

    $('#teach-main').innerHTML =
      (classes.length ? '<div class="card pad" style="margin-bottom:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="font-size:14px">班级</b>' +
        '<button class="chip' + (this.cls ? '' : ' on') + '" data-c="">全部</button>' +
        classes.map(function (c) { return '<button class="chip' + (Dash.cls === c ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' : '') +
      '<div class="card pad" style="padding:0">' +
      '<table class="tbl"><thead><tr><th>姓名</th><th>班级</th><th>练习量</th><th>正确率</th><th>模考卷</th><th>最近活跃</th><th>薄弱提示</th><th>操作</th></tr></thead><tbody>' +
      shown.map(function (r) {
        const weak = Dash.weakOf(r.s.sid, recs);
        return '<tr><td><b>' + esc(r.s.name) + '</b></td><td>' + esc(r.s.cls || '—') + '</td>' +
          '<td>' + r.n + ' 题</td>' +
          '<td><span class="rate ' + (r.rate >= 85 ? 'g' : r.rate >= 60 ? 'y' : 'r') + '">' + (r.n ? r.rate + '%' : '—') + '</span></td>' +
          '<td>' + r.papers + ' 次</td>' +
          '<td>' + (r.last ? new Date(r.last).toLocaleDateString('zh-CN') + ' ' + new Date(r.last).toTimeString().slice(0, 5) : '—') + '</td>' +
          '<td>' + (weak.length ? weak.slice(0, 2).map(function (w) { return '<span class="pill warn">' + esc(w) + '</span>'; }).join(' ') : '<span class="muted">无</span>') + '</td>' +
          '<td><button class="minibtn" data-view="' + esc(r.s.sid) + '">查看报告</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('#teach-main [data-c]').forEach(function (b) { b.onclick = function () { Dash.cls = b.dataset.c; Dash.render(); }; });
    $$('#teach-main [data-view]').forEach(function (b) {
      b.onclick = function () { Dash.sel = b.dataset.view; Dash.tab = 'stu2'; Dash.render(); };
    });
  },

  weakOf: function (sid, recs) {
    const m = {};
    recs.filter(function (r) { return r.sid === sid; }).forEach(function (r) {
      (r.det || []).forEach(function (d) { m[d.kp] = m[d.kp] || { n: 0, ok: 0 }; m[d.kp].n++; if (d.ok) m[d.kp].ok++; });
    });
    return Object.keys(m).filter(function (k) { return m[k].n >= 3 && m[k].ok / m[k].n < 0.6; })
      .sort(function (a, b) { return m[a].ok / m[a].n - m[b].ok / m[b].n; });
  },

  /* ---------------- 知识点掌握度 ---------------- */
  tabKp: function (recs) {
    const m = {};
    recs.forEach(function (r) {
      (r.det || []).forEach(function (d) { const k = d.kp || '音乐常识'; m[k] = m[k] || { n: 0, ok: 0 }; m[k].n++; if (d.ok) m[k].ok++; });
    });
    const ks = Object.keys(m).sort(function (a, b) { return m[a].ok / m[a].n - m[b].ok / m[b].n; });
    if (!ks.length) { $('#teach-main').innerHTML = '<div class="card pad empty">还没有答题数据。</div>'; return; }
    $('#teach-main').innerHTML =
      '<div class="card pad"><div class="pmeta" style="margin-bottom:10px">按正确率从低到高排列——<b>越靠前越需要全班补讲</b>。样本少于 3 次的仅供参考。</div>' +
      ks.map(function (k) {
        const v = m[k], r = Math.round(v.ok / v.n * 100);
        return '<div class="kprow"><div class="kp-n">' + esc(k) + '</div>' +
          '<div class="bar"><i class="' + (r >= 85 ? 'g' : r >= 60 ? 'y' : 'r') + '" style="width:' + r + '%"></i></div>' +
          '<div class="kp-v">' + r + '% <small>' + v.ok + '/' + v.n + '</small></div></div>';
      }).join('') + '</div>';
  },

  /* ---------------- 题目分析 ---------------- */
  tabQ: function (recs) {
    const m = {};
    recs.forEach(function (r) {
      (r.det || []).forEach(function (d) {
        const k = d.qid; m[k] = m[k] || { n: 0, ok: 0, kp: d.kp, wrong: {} };
        m[k].n++; if (d.ok) m[k].ok++; else if (d.pick >= 0) m[k].wrong[d.pick] = (m[k].wrong[d.pick] || 0) + 1;
      });
    });
    const ks = Object.keys(m).filter(function (k) { return m[k].n >= 2; })
      .sort(function (a, b) { return m[a].ok / m[a].n - m[b].ok / m[b].n; }).slice(0, 25);
    if (!ks.length) { $('#teach-main').innerHTML = '<div class="card pad empty">还没有足够的答题数据（需同一题被作答 2 次以上）。</div>'; return; }
    $('#teach-main').innerHTML =
      '<div class="card pad"><div class="pmeta" style="margin-bottom:10px">全班正确率最低的 25 道题——<b>这些题建议课堂统一讲评</b>。</div>' +
      ks.map(function (k, i) {
        const v = m[k], r = Math.round(v.ok / v.n * 100);
        const t = this.qText(k);
        return '<div class="rev"><div class="rev-h"><span class="rev-ic ' + (r >= 60 ? 'ok' : 'no') + '">' + (i + 1) + '</span>' +
          '<span>' + esc(String(t).slice(0, 46)) + (String(t).length > 46 ? '…' : '') + '</span></div>' +
          '<div class="rev-body"><span class="pill">' + esc(v.kp || '—') + '</span> <span class="pill">作答 ' + v.n + ' 次</span> ' +
          '<span class="rate ' + (r >= 85 ? 'g' : r >= 60 ? 'y' : 'r') + '">正确率 ' + r + '%</span></div></div>';
      }, this).join('') + '</div>';
  },

  /* ---------------- 个人报告 ---------------- */
  tabPerson: function (recs, stus) {
    if (!stus.length) { $('#teach-main').innerHTML = '<div class="card pad empty">还没有学生建档。</div>'; return; }
    if (!this.sel || !Students.find(this.sel)) this.sel = stus[0].sid;
    const s = Students.find(this.sel);
    const rs = recs.filter(function (r) { return r.sid === this.sel; }.bind(this)).sort(function (a, b) { return b.ts - a.ts; });
    const n = rs.reduce(function (a, r) { return a + (r.cnt || 0); }, 0);
    const o = rs.reduce(function (a, r) { return a + (r.right || 0); }, 0);
    const rate = n ? Math.round(o / n * 100) : 0;
    const weak = this.weakOf(this.sel, recs);
    const kpM = {};
    rs.forEach(function (r) { (r.det || []).forEach(function (d) { const k = d.kp || '音乐常识'; kpM[k] = kpM[k] || { n: 0, ok: 0 }; kpM[k].n++; if (d.ok) kpM[k].ok++; }); });
    const kps = Object.keys(kpM).sort(function (a, b) { return kpM[a].ok / kpM[a].n - kpM[b].ok / kpM[b].n; });
    const wrongs = [];
    rs.forEach(function (r) { (r.det || []).forEach(function (d) { if (!d.ok) wrongs.push({ qid: d.qid, kp: d.kp, src: d.src, ts: r.ts, title: r.title }); }); });

    $('#teach-main').innerHTML =
      '<div class="card pad" style="margin-bottom:14px"><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
      '<b style="margin-right:6px">选择学生</b>' +
      stus.map(function (x) { return '<button class="chip' + (x.sid === Dash.sel ? ' on' : '') + '" data-s="' + esc(x.sid) + '">' + esc(x.name) + '<small>' + esc(x.cls || '—') + '</small></button>'; }).join('') +
      '</div></div>' +
      '<div class="kpis"><div class="kpi"><b>' + esc(s.name) + '</b><span>' + esc(s.cls || '未填班级') + '</span></div>' +
      '<div class="kpi"><b>' + n + '</b><span>累计答题</span></div>' +
      '<div class="kpi"><b>' + rate + '%</b><span>总正确率</span></div>' +
      '<div class="kpi"><b>' + rs.length + '</b><span>练习次数</span></div>' +
      '<div class="kpi"><b>' + wrongs.length + '</b><span>累计错题</span></div></div>' +
      (weak.length ? '<div class="card pad" style="margin-top:14px"><b>查漏补缺建议</b><div style="margin-top:8px">' +
        weak.map(function (k) { return '<span class="pill warn" style="margin-right:6px">' + esc(k) + ' ' + kpM[k].ok + '/' + kpM[k].n + '</span>'; }).join('') +
        '</div><div class="muted" style="margin-top:8px">优先复习以上知识点：先过「音乐知识速查」，再用练习题库的「知识点筛选」定向刷题。</div></div>' : '') +
      '<div class="card pad" style="margin-top:14px"><b>知识点掌握度</b>' +
      (kps.length ? kps.map(function (k) {
        const v = kpM[k], r = Math.round(v.ok / v.n * 100);
        return '<div class="kprow"><div class="kp-n">' + esc(k) + '</div><div class="bar"><i class="' + (r >= 85 ? 'g' : r >= 60 ? 'y' : 'r') + '" style="width:' + r + '%"></i></div><div class="kp-v">' + r + '% <small>' + v.ok + '/' + v.n + '</small></div></div>';
      }).join('') : '<div class="muted" style="margin-top:8px">暂无数据</div>') + '</div>' +
      '<h2 class="sec">练习记录（最近 20 次）</h2>' +
      (rs.length ? '<div class="card pad">' + rs.slice(0, 20).map(function (r) {
        return '<div class="rrow"><span class="tag ' + (r.kind === 'paper' ? 'blue' : 'gray') + '">' + (r.kind === 'paper' ? '模考' : '练习') + '</span>' +
          '<b>' + esc(r.title) + '</b><span class="muted">' + new Date(r.ts).toLocaleString('zh-CN') + '</span>' +
          '<span class="rate ' + (Math.round(r.right / r.cnt * 100) >= 85 ? 'g' : Math.round(r.right / r.cnt * 100) >= 60 ? 'y' : 'r') + '">' + r.right + '/' + r.cnt + '</span>' +
          '<span class="muted">' + fmt(r.sec) + '</span></div>';
      }).join('') + '</div>' : '<div class="card pad empty">该学生还没有答题记录。</div>') +
      (wrongs.length ? '<h2 class="sec">错题清单（最近 30 条）</h2><div class="card pad">' +
        wrongs.slice(-30).reverse().map(function (w, i) {
          return '<div class="rev"><div class="rev-h"><span class="rev-ic no">' + (i + 1) + '</span><span>' + esc(String(this.qText(w.qid)).slice(0, 50)) + '</span></div>' +
            '<div class="rev-body"><span class="pill">' + esc(w.kp || '—') + '</span> <span class="muted">' + esc(w.src || '') + '</span></div></div>';
        }, this).join('') + '</div>' : '') +
      '<div class="exam-foot"><button class="nbtn" id="pp-csv">导出该生错题 CSV</button>' +
      '<button class="nbtn danger" id="pp-del">删除该生档案与数据</button></div>';

    $$('#teach-main [data-s]').forEach(function (b) { b.onclick = function () { Dash.sel = b.dataset.s; Dash.render(); }; });
    const dc = $('#pp-csv');
    if (dc) dc.onclick = function () {
      const rows = [['题目', '知识点', '教材出处', '练习标题', '时间']];
      wrongs.forEach(function (w) { rows.push([Dash.qText(w.qid), w.kp || '', w.src || '', w.title, new Date(w.ts).toLocaleString('zh-CN')]); });
      dl(new Blob(['\ufeff' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
        '错题清单-' + s.name + '-' + stamp() + '.csv');
    };
    const dd = $('#pp-del');
    if (dd) dd.onclick = function () {
      if (!confirm('删除 ' + s.name + ' 的档案与全部答题记录？')) return;
      Students.remove(s.sid); Dash.sel = null; toast('已删除'); Dash.render();
    };
  },

  /* ---------------- CSV 导出 ---------------- */
  exportCSV: function () {
    const recs = Records.all();
    if (!recs.length) { toast('还没有答题记录'); return; }
    const rows = [['姓名', '班级', '类型', '标题', '答对', '总题数', '正确率', '用时(秒)', '时间']];
    recs.forEach(function (r) {
      rows.push([r.name, r.cls, r.kind === 'paper' ? '模考卷' : '练习', r.title, r.right, r.cnt,
      r.cnt ? Math.round(r.right / r.cnt * 100) + '%' : '', r.sec, new Date(r.ts).toLocaleString('zh-CN')]);
    });
    dl(new Blob(['\ufeff' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
      '音乐学情数据-' + stamp() + '.csv');
    toast('已导出 CSV，可用 Excel 打开');
  },

  /* ---------------- 音频管理（教师端） ---------------- */
  audioPanel: function () {
    const need = Object.keys(MELODY).map(function (id) { return MELODY[id].n; });
    const inner =
      '<div class="muted" style="margin-bottom:12px">' +
      '上传音频后<b>立即对全站题目生效</b>（本机）。要把这批音频发给其他电脑，点「导出音频包」得到一个 zip，' +
      '在另一台机器的这里点「导入音频包」即可。</div>' +
      '<div class="drop" id="tdrop">把音频文件拖到这里（支持多选 / 整个文件夹）</div>' +
      '<div style="display:flex;gap:8px;margin:12px 0;flex-wrap:wrap">' +
      '<button class="minibtn" id="ta-file">选择音频文件</button>' +
      '<button class="minibtn" id="ta-dir">选择整个文件夹</button>' +
      '<button class="minibtn" id="ta-probe">自动探测 audio 目录</button>' +
      '<button class="minibtn" id="ta-zip">导入音频包(.zip)</button>' +
      '<button class="minibtn" id="ta-exp">导出音频包(.zip)</button>' +
      '<button class="minibtn danger" id="ta-clear">清空本地音频</button>' +
      '<input type="file" id="tfi" multiple accept="audio/*" class="hidden">' +
      '<input type="file" id="tdi" webkitdirectory multiple class="hidden">' +
      '<input type="file" id="tzi" accept=".zip,application/zip" class="hidden">' +
      '</div>' +
      '<div class="muted" id="ta-sum" style="margin-bottom:8px"></div>' +
      '<div id="ta-list" style="max-height:320px;overflow:auto"></div>';
    modal('音频管理（教师端）', inner, function (root) {
      function refresh() {
        const matched = need.filter(function (n) { return Audio.has(n); }).length;
        root.querySelector('#ta-sum').innerHTML = '听辨曲目：<b>' + matched + ' / ' + need.length + '</b> 已接入真实音频' +
          '　·　已导入文件 <b>' + Object.keys(Audio.imported).length + '</b> 个';
        root.querySelector('#ta-list').innerHTML = need.map(function (n) {
          const ok = Audio.has(n);
          const M = Object.keys(MELODY).filter(function (id) { return MELODY[id].n === n; })[0];
          return '<div class="am-item"><span class="tag ' + (ok ? 'g' : 'gray') + '">' + (ok ? '真实音频' : '合成音') + '</span>' +
            '<div class="am-name">' + esc(n) + '<small>' + esc(BOOKS[MELODY[M].b]) + (MELODY[M].l ? ' · ' + esc(MELODY[M].l) : '') + '</small></div></div>';
        }).join('');
      }
      refresh();
      function take(files) {
        const r = Audio.ingest(files);
        toast('成功匹配 ' + r.ok.length + ' 个' + (r.fail.length ? '，' + r.fail.length + ' 个未识别' : ''));
        refresh();
      }
      const dz = root.querySelector('#tdrop');
      ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); }); });
      dz.addEventListener('drop', function (e) { take(e.dataTransfer.files); });
      root.querySelector('#ta-file').onclick = function () { root.querySelector('#tfi').click(); };
      root.querySelector('#ta-dir').onclick = function () { root.querySelector('#tdi').click(); };
      root.querySelector('#tfi').onchange = function (e) { take(e.target.files); e.target.value = ''; };
      root.querySelector('#tdi').onchange = function (e) { take(e.target.files); e.target.value = ''; };
      root.querySelector('#ta-probe').onclick = function () {
        let n = 0, done = 0; toast('正在探测 audio 目录…');
        need.forEach(function (name) {
          if (Audio.has(name)) { done++; return; }
          Audio.probe(name, function (ok) { done++; if (ok) n++; if (done >= need.length) { toast('探测完成，新增 ' + n + ' 首'); refresh(); } });
        });
      };
      root.querySelector('#ta-clear').onclick = function () { Audio.clear(); refresh(); toast('已清空'); };
      root.querySelector('#ta-zip').onclick = function () { root.querySelector('#tzi').click(); };
      root.querySelector('#tzi').onchange = function (e) {
        const f = e.target.files[0]; if (!f) return;
        toast('正在导入音频包…');
        f.arrayBuffer().then(function (buf) {
          const es = Zip.read(buf); let ok = 0; const fail = [];
          es.forEach(function (en) {
            const nm = en.name.replace(/^.*[\\/]/, '');
            const canon = Audio.matchName(nm);
            if (!canon) { fail.push(nm); return; }
            const blob = new Blob([en.data], { type: /\.(m4a|aac)$/i.test(nm) ? 'audio/mp4' : /\.(wav)$/i.test(nm) ? 'audio/wav' : /\.(ogg)$/i.test(nm) ? 'audio/ogg' : 'audio/mpeg' });
            Audio.imported[canon] = blob;
            Audio.map[canon] = { url: URL.createObjectURL(blob), kind: 'imported' };
            ok++;
          });
          Audio.persist(); refresh();
          toast('音频包导入完成：匹配 ' + ok + ' 首' + (fail.length ? '，未识别 ' + fail.length + ' 个' : ''));
        }).catch(function (err) { alert('导入失败：' + err.message); });
        e.target.value = '';
      };
      root.querySelector('#ta-exp').onclick = function () {
        const keys = Object.keys(Audio.imported);
        if (!keys.length) { toast('还没有导入任何音频文件'); return; }
        toast('正在打包…');
        Promise.all(keys.map(function (k) {
          return Audio.imported[k].arrayBuffer().then(function (b) {
            return { name: k.replace(/[\\/:*?"<>|]/g, '_') + '.mp3', data: new Uint8Array(b) };
          });
        })).then(function (files) {
          dl(Zip.make(files), '音乐听辨音频包-' + keys.length + '首-' + stamp() + '.zip');
          toast('已导出 ' + files.length + ' 首音频');
        }).catch(function () { alert('打包失败，请重试'); });
      };
    });
  }
};

window.Dash = Dash;
