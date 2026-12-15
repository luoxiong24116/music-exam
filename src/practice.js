/* ===========================================================
   练习模式：2000 题库 · 分册/知识点/题型筛选 · 进度按学生保存
   依赖：QBANK(qbank.js)、app.js 的 Player / $ / $$ / esc / toast / load / save / go
   =========================================================== */
const LS_PRAC = 'mzzk_prac_v1';
const KP_THEORY = { '乐理基础': 1, '节奏节拍': 1, '音程和弦': 1, '调式音阶': 1, '速度力度': 1 };

const Prac = {
  cur: null,
  prog: function () { return load(LS_PRAC, {}); },
  put: function (qid, ok, tries) {
    const p = this.prog();
    p[qid] = { ok: ok, tries: tries || 1, ts: Date.now() };
    save(LS_PRAC, p);
  },
  kindOf: function (q) {
    if (q.t === 'L') return 'L';
    if (q.t === 'J') return 'J';
    return KP_THEORY[q.kp] ? 'Y' : 'C';
  },
  kinds: function () { return { 'L': '听辨题', 'C': '常识单选', 'J': '判断题', 'Y': '乐理题' }; },

  /* ---------------- 学生主页：练习入口卡片 ---------------- */
  renderEntry: function () {
    const box = $('#prac-entry'); if (!box) return;
    const p = this.prog(), all = QBANK.length;
    const done = Object.keys(p).length, ok = Object.values(p).filter(function (x) { return x.ok; }).length;
    const rate = done ? Math.round(ok / done * 100) : 0;
    const bks = {};
    QBANK.forEach(function (q) { const k = q.bk || '知识'; bks[k] = bks[k] || { n: 0, d: 0 }; bks[k].n++; if (p[q.id]) bks[k].d++; });
    const BN = { '7A': '七上', '7B': '七下', '8A': '八上', '8B': '八下', '9A': '九上', '': '知识点' };
    box.innerHTML =
      '<div class="card pad prac-card">' +
      '<div class="prac-top"><div><h3 style="margin:0">练习题库 · ' + all + ' 题</h3>' +
      '<div class="pmeta">已练 ' + done + ' 题 · 正确率 ' + rate + '% · 按你的姓名单独保存进度</div></div>' +
      '<button class="pbtn main" id="prac-start">开始练习</button></div>' +
      '<div class="bar" style="margin:12px 0 8px"><i style="width:' + Math.round(done / all * 100) + '%"></i></div>' +
      '<div class="prac-bks">' + Object.keys(bks).map(function (k) {
        const b = bks[k], r = b.n ? Math.round(b.d / b.n * 100) : 0;
        return '<div class="pchip"><b>' + (BN[k] || k) + '</b><span>' + b.d + '/' + b.n + '</span>' +
          '<div class="bar sm"><i style="width:' + r + '%"></i></div></div>';
      }).join('') + '</div>' +
      '<div class="pmeta" style="margin-top:10px">四种模式：<b>继续练习</b>（只出没做过的）· <b>错题重做</b> · <b>全部重做</b> · <b>专项筛选</b>（按册 / 知识点 / 题型）</div>' +
      '</div>';
    $('#prac-start').onclick = function () { Prac.openSetup(); };
  },

  /* ---------------- 组卷设置弹窗 ---------------- */
  openSetup: function () {
    const p = this.prog();
    const wrongN = Object.values(p).filter(function (x) { return x.ok === false; }).length;
    const BK = [['', '全部册别'], ['7A', '七年级上册'], ['7B', '七年级下册'], ['8A', '八年级上册'], ['8B', '八年级下册'], ['9A', '九年级上册']];
    const kps = []; const m = {};
    QBANK.forEach(function (q) { if (!m[q.kp]) { m[q.kp] = 1; kps.push(q.kp); } });
    kps.sort();
    const K = this.kinds();
    const inner =
      '<div class="fld"><label>范围 · 册别</label><div class="seg" data-g="bk">' +
      BK.map(function (b, i) { return '<button class="sg' + (i === 0 ? ' on' : '') + '" data-v="' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="fld"><label>范围 · 知识点</label><div class="seg wrap" data-g="kp">' +
      '<button class="sg on" data-v="">全部</button>' + kps.map(function (k) { return '<button class="sg" data-v="' + esc(k) + '">' + esc(k) + '</button>'; }).join('') + '</div></div>' +
      '<div class="fld"><label>范围 · 题型</label><div class="seg" data-g="kind">' +
      '<button class="sg on" data-v="">全部</button>' + Object.keys(K).map(function (k) { return '<button class="sg" data-v="' + k + '">' + K[k] + '</button>'; }).join('') + '</div></div>' +
      '<div class="fld"><label>练习模式</label><div class="seg" data-g="mode">' +
      '<button class="sg on" data-v="cont">继续练习（未做过）</button>' +
      '<button class="sg" data-v="wrong">错题重做（' + wrongN + '）</button>' +
      '<button class="sg" data-v="all">全部重做</button></div></div>' +
      '<div class="fld"><label>每组题量</label><div class="seg" data-g="size">' +
      [10, 20, 30, 50].map(function (n, i) { return '<button class="sg' + (i === 1 ? ' on' : '') + '" data-v="' + n + '">' + n + ' 题</button>'; }).join('') +
      '</div></div>' +
      '<div class="muted" id="setup-info" style="margin-top:6px"></div>';
    modal('开始练习', inner, function (root) {
      const sel = { bk: '', kp: '', kind: '', mode: 'cont', size: 20 };
      function info() {
        const list = Prac.build(sel);
        root.querySelector('#setup-info').innerHTML = '符合条件：<b>' + list.length + '</b> 题，本组实际出题 <b>' + Math.min(sel.size, list.length) + '</b> 题。';
      }
      info();
      $$('.seg', root).forEach(function (g) {
        $$('.sg', g).forEach(function (b) {
          b.onclick = function () {
            $$('.sg', g).forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on');
            sel[g.dataset.g] = g.dataset.g === 'size' ? +b.dataset.v : b.dataset.v;
            info();
          };
        });
      });
      const ok = document.createElement('div');
      ok.className = 'exam-foot';
      ok.innerHTML = '<button class="nbtn" id="ps-cancel">取消</button><button class="nbtn main" id="ps-go">开始</button>';
      root.appendChild(ok);
      root.querySelector('#ps-cancel').onclick = closeModal;
      root.querySelector('#ps-go').onclick = function () {
        const list = Prac.build(sel);
        if (!list.length) { toast('该条件下没有题目，请放宽筛选'); return; }
        closeModal();
        Prac.start(list.slice(0, sel.size), sel);
      };
    });
  },

  build: function (sel) {
    const p = this.prog();
    let arr = QBANK.filter(function (q) {
      if (sel.bk && q.bk !== sel.bk) return false;
      if (sel.kp && q.kp !== sel.kp) return false;
      if (sel.kind && Prac.kindOf(q) !== sel.kind) return false;
      return true;
    });
    if (sel.mode === 'cont') {
      const f = arr.filter(function (q) { return !p[q.id]; });
      if (f.length) arr = f;
    } else if (sel.mode === 'wrong') {
      arr = arr.filter(function (q) { return p[q.id] && p[q.id].ok === false; });
    }
    return arr;
  },

  /* ---------------- 开始一组 ---------------- */
  start: function (list, sel) {
    this.cur = { list: list, i: 0, picks: new Array(list.length).fill(null), t0: Date.now(), sel: sel || {}, shown: false };
    window.ROLE = window.ROLE || 'student';
    Portal.applyChrome();
    go('prac');
    this.render();
  },

  render: function () {
    const c = this.cur; if (!c) return;
    const q = c.list[c.i];
    $('#prac-prog').textContent = '第 ' + (c.i + 1) + ' / ' + c.list.length + ' 题';
    $('#prac-bar').style.width = Math.round((c.i) / c.list.length * 100) + '%';
    $('#prac-scope').textContent = (c.sel.bk ? { '7A': '七上', '7B': '七下', '8A': '八上', '8B': '八下', '9A': '九上' }[c.sel.bk] + ' · ' : '') +
      (c.sel.kp ? c.sel.kp + ' · ' : '') + (c.sel.kind ? this.kinds()[c.sel.kind] : '混合') + ' · ' +
      ({ cont: '继续练习', wrong: '错题重做', all: '全部重做' }[c.sel.mode] || '练习');
    const TT = { L: '听辨', C: '常识', J: '判断', Y: '乐理' };
    let h = '<div class="pcard q">' +
      '<div class="qhead"><span class="tag blue">' + TT[this.kindOf(q)] + '</span>' +
      '<span class="tag gray">' + esc(q.kp) + '</span>' +
      '<span class="muted">' + esc(q.src) + '</span></div>' +
      '<div class="stem">' + esc(q.q) + '</div>';
    if (q.au) {
      h += '<div class="play-row"><button class="playbtn" id="pplay">▶ 播放音频</button>' +
        '<span class="tag g hidden" id="preal">真实音频</span>' +
        '<span class="tag gray" id="ptag">合成音</span>' +
        '<span class="muted" id="pcnt"></span>' +
        '<span class="muted" id="phint" style="margin-left:auto;cursor:pointer;text-decoration:underline">💡 看提示</span></div>' +
        '<div class="wave"><i id="pwave"></i></div>';
    }
    h += '<div class="opts" id="popts">' + q.op.map(function (o, k) {
      return '<button class="opt" data-k="' + k + '"><span class="ok">' + 'ABCD'[k] + '</span>' + esc(o) + '</button>';
    }).join('') + '</div>' +
      '<div id="pfb"></div>' +
      '<div class="exam-foot" style="margin-top:14px"><button class="nbtn" id="pquit">结束本组</button>' +
      '<button class="nbtn main hidden" id="pnext">下一题</button></div></div>';
    $('#prac-body').innerHTML = h;

    $$('#popts .opt').forEach(function (b) {
      b.onclick = function () { Prac.pick(+b.dataset.k); };
    });
    const nx = $('#pnext'); if (nx) nx.onclick = function () { Prac.next(); };
    $('#pquit').onclick = function () { Prac.finish(); };
    const pb = $('#pplay');
    if (pb) {
      pb.onclick = function () { Prac.play(); };
      const hint = $('#phint');
      if (hint) hint.onclick = function () {
        const name = (q.au && q.au.k === 'melody' && MELODY[q.au.id]) ? MELODY[q.au.id].n : '';
        toast(name ? ('这首是《' + name + '》' + (MELODY[q.au.id].l ? '　' + MELODY[q.au.id].l : '')) : '提示：注意听音色、节奏与力度变化');
      };
    }
  },

  play: function () {
    const c = this.cur; if (!c) return;
    const q = c.list[c.i]; if (!q.au) return;
    const b = $('#pplay'); if (b) { b.disabled = true; b.textContent = '▶ 播放中…'; }
    Player.play(q.au, {
      onStart: function (kind) {
        const t = $('#ptag'), r = $('#preal');
        if (t) t.classList.toggle('hidden', kind === 'real');
        if (r) r.classList.toggle('hidden', kind !== 'real');
      },
      onTick: function (p) { const w = $('#pwave'); if (w) w.style.width = Math.round(p * 100) + '%'; },
      onEnd: function () {
        if (b) { b.disabled = false; b.textContent = '▶ 再听一遍'; }
        const w = $('#pwave'); if (w) w.style.width = '0%';
      }
    });
  },

  pick: function (k) {
    const c = this.cur; if (!c || c.picks[c.i] != null) return;
    const q = c.list[c.i];
    c.picks[c.i] = k;
    const ok = k === q.an;
    Player.stop();
    const tries = (this.prog()[q.id] || {}).tries || 0;
    this.put(q.id, ok, tries + 1);
    $$('#popts .opt').forEach(function (b, j) {
      b.disabled = true;
      if (j === q.an) b.classList.add('right');
      else if (j === k) b.classList.add('wrong');
    });
    $('#pfb').innerHTML = '<div class="fb ' + (ok ? 'ok' : 'no') + '">' +
      (ok ? '✔ 回答正确' : '✘ 回答错误，正确答案是 ' + 'ABCD'[q.an] + '. ' + esc(q.op[q.an])) +
      '</div><div class="ana">' + esc(q.ex) + '<div class="muted" style="margin-top:5px">教材出处：' + esc(q.src) + '</div></div>';
    const nx = $('#pnext');
    if (nx) {
      nx.classList.remove('hidden');
      nx.textContent = c.i >= c.list.length - 1 ? '查看本组小结' : '下一题';
    }
    if (c.i >= c.list.length - 1) { /* 末题由按钮触发 finish */ }
  },

  next: function () {
    const c = this.cur; if (!c) return;
    if (c.i >= c.list.length - 1) { this.finish(); return; }
    c.i++; this.render();
  },

  finish: function () {
    const c = this.cur; if (!c) return;
    Player.stop();
    const items = c.list.map(function (q, i) { return { q: q, pick: c.picks[i] }; });
    const answered = items.filter(function (x) { return x.pick != null; });
    const sec = Math.round((Date.now() - c.t0) / 1000);
    if (answered.length) {
      const title = (c.sel.kp || { cont: '继续练习', wrong: '错题重做', all: '全部重做' }[c.sel.mode] || '练习') + ' · ' + answered.length + ' 题';
      Records.addPrac(title, answered, sec);
    }
    const right = answered.filter(function (x) { return x.pick === x.q.an; }).length;
    const rate = answered.length ? Math.round(right / answered.length * 100) : 0;
    const wrongList = answered.filter(function (x) { return x.pick !== x.q.an; });
    const kpStat = {};
    answered.forEach(function (x) { const k = x.q.kp; kpStat[k] = kpStat[k] || { n: 0, ok: 0 }; kpStat[k].n++; if (x.pick === x.q.an) kpStat[k].ok++; });
    const weak = Object.keys(kpStat).filter(function (k) { return kpStat[k].ok / kpStat[k].n < 0.6; });
    let h = '<div class="score-hero"><div class="score-ring"><span class="score-num">' + rate + '</span><small>%</small></div>' +
      '<div style="margin-top:6px;font-size:13px;opacity:.92">本组 ' + answered.length + ' 题，答对 ' + right + ' 题，用时 ' + fmt(sec) + '</div></div>' +
      '<div class="kpis"><div class="kpi"><b>' + right + '/' + answered.length + '</b><span>答对</span></div>' +
      '<div class="kpi"><b>' + wrongList.length + '</b><span>错题（已入错题本）</span></div>' +
      '<div class="kpi"><b>' + fmt(sec) + '</b><span>用时</span></div></div>';
    if (weak.length) h += '<div class="card pad" style="margin-top:14px"><b>本组薄弱知识点</b><div style="margin-top:8px">' +
      weak.map(function (k) { return '<span class="pill warn" style="margin-right:6px">' + esc(k) + ' ' + kpStat[k].ok + '/' + kpStat[k].n + '</span>'; }).join('') +
      '</div><div class="muted" style="margin-top:8px">建议：回到知识速查复习这几项，再用「错题重做」练一遍。</div></div>';
    if (wrongList.length) {
      h += '<h2 class="sec">本组错题解析</h2>' + wrongList.map(function (x, i) {
        return '<div class="rev"><div class="rev-h"><span class="rev-ic no">' + (i + 1) + '</span><span>' + esc(x.q.q) + '</span></div>' +
          '<div class="rev-body"><div class="line">正确答案：<b>' + esc(x.q.op[x.q.an]) + '</b></div>' +
          '<div class="ana">' + esc(x.q.ex) + '<div class="muted" style="margin-top:5px">教材出处：' + esc(x.q.src) + '</div></div></div></div>';
      }).join('');
    }
    h += '<div class="exam-foot"><button class="nbtn" id="pf-home">返回练习首页</button>' +
      '<button class="nbtn main" id="pf-again">再来一组</button></div>';
    $('#prac-body').innerHTML = h;
    $('#prac-prog').textContent = '本组完成';
    $('#prac-bar').style.width = '100%';

    /* 错题入错题本 */
    const wb = load(K.wrong, []);
    wrongList.forEach(function (x) {
      const key = 'P#' + x.q.id;
      if (!wb.some(function (w) { return w.key === key; })) {
        wb.push({ key: key, pid: 'PRAC', pname: '练习题库', qi: 0, q: { st: x.q.q, op: x.q.op, an: x.q.an, ex: x.q.ex, src: x.q.src, t: x.q.t, au: x.q.au } });
      }
    });
    save(K.wrong, wb);

    $('#pf-home').onclick = function () {
      Prac.cur = null; renderHome(); Prac.renderEntry(); go('home');
    };
    $('#pf-again').onclick = function () {
      const sel = Prac.cur.sel; Prac.cur = null;
      Prac.openSetup();
    };
  }
};

/* 键盘：练习模式 1-4 选择，Enter 下一题 */
document.addEventListener('keydown', function (e) {
  if (S.view !== 'prac' || !Prac.cur || $('#mask')) return;
  if (/^[1-4]$/.test(e.key)) { const b = $$('#popts .opt')[+e.key - 1]; if (b && !b.disabled) b.click(); }
  if (e.key === 'Enter') { const n = $('#pnext'); if (n && !n.classList.contains('hidden')) n.click(); }
  if (e.key === ' ' && $('#pplay')) { e.preventDefault(); $('#pplay').click(); }
});

window.Prac = Prac;
