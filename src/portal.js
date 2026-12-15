/* ===========================================================
   门户层：角色入口 / 学生档案 / 答题流水 / 成绩包导入导出
   依赖：app.js（$、$$、esc、toast、save、load、go、renderHome）
   =========================================================== */
const LS = {
  stu: 'mzzk_students_v1',
  rec: 'mzzk_records_v1',
  teach: 'mzzk_teach_v1'
};
function lget(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { alert('浏览器存储空间不足，请清理后重试'); } }

/* ---------------- 学生档案 ---------------- */
const Students = {
  all: function () { return lget(LS.stu, []); },
  find: function (sid) { return this.all().filter(function (s) { return s.sid === sid; })[0] || null; },
  upsert: function (name, cls) {
    name = String(name || '').trim(); cls = String(cls || '').trim();
    if (!name) { toast('请填写姓名'); return null; }
    const sid = name + '@' + cls;
    const all = this.all();
    const hit = all.filter(function (s) { return s.sid === sid; })[0];
    if (hit) { hit.last = Date.now(); }
    else all.push({ sid: sid, name: name, cls: cls, created: Date.now(), last: Date.now() });
    lset(LS.stu, all);
    return { sid: sid, name: name, cls: cls };
  },
  remove: function (sid) {
    lset(LS.stu, this.all().filter(function (s) { return s.sid !== sid; }));
    Records.drop(sid);
  }
};

/* ---------------- 答题流水（教师端看板数据源） ---------------- */
const Records = {
  all: function () { return lget(LS.rec, []); },
  add: function (r) {
    const all = this.all();
    r.id = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    r.ts = Date.now();
    all.push(r);
    if (all.length > 4000) all.splice(0, all.length - 4000);   /* 防止无限增长 */
    lset(LS.rec, all);
    return r;
  },
  addPaper: function (p, answers, score, used) {
    const det = p.qs.map(function (q, i) {
      return { qid: p.id + '#' + i, ok: answers[i] === q.an, pick: answers[i] == null ? -1 : answers[i], kp: q.kp || '作品常识', src: q.src || '' };
    });
    return this.add({
      sid: curSid(), name: (window.CUR && CUR.name) || '未署名', cls: (window.CUR && CUR.cls) || '',
      kind: 'paper', ref: p.id, title: p.name,
      score: score, total: p.qs.length * SCORE_PER, sec: used,
      right: det.filter(function (d) { return d.ok; }).length, cnt: p.qs.length, det: det
    });
  },
  addPrac: function (title, items, sec) {
    const det = items.map(function (it) {
      return { qid: it.q.id, ok: it.pick === it.q.an, pick: it.pick == null ? -1 : it.pick, kp: it.q.kp || '音乐常识', src: it.q.src || '' };
    });
    const right = det.filter(function (d) { return d.ok; }).length;
    return this.add({
      sid: curSid(), name: (window.CUR && CUR.name) || '未署名', cls: (window.CUR && CUR.cls) || '',
      kind: 'prac', ref: 'PRAC', title: title,
      score: right * SCORE_PER, total: det.length * SCORE_PER, sec: sec,
      right: right, cnt: det.length, det: det
    });
  },
  drop: function (sid) { lset(LS.rec, this.all().filter(function (r) { return r.sid !== sid; })); },
  clear: function () { lset(LS.rec, []); },
  /* 导出成绩包 */
  pack: function () {
    const pack = { v: 1, type: 'mzzk-pack', ts: Date.now(), students: Students.all(), records: this.all() };
    Students.all().forEach(function (s) {
      pack.practice = pack.practice || {};
      try { pack.practice[s.sid] = JSON.parse(localStorage.getItem('mzzk_prac_v1::' + s.sid) || '{}'); } catch (e) { pack.practice[s.sid] = {}; }
      try { pack.progress = pack.progress || {}; pack.progress[s.sid] = JSON.parse(localStorage.getItem('mzzk_prog_v1::' + s.sid) || '{}'); } catch (e) { }
    });
    return pack;
  },
  /* 只导出某一个学生的成绩包 */
  myPack: function (sid) {
    const p = this.pack();
    p.students = p.students.filter(function (s) { return s.sid === sid; });
    p.records = p.records.filter(function (r) { return r.sid === sid; });
    p.only = sid;
    return p;
  },
  /* 导入成绩包（合并去重） */
  unpack: function (obj, mode) {
    if (!obj || obj.type !== 'mzzk-pack') { alert('不是有效的成绩包文件'); return 0; }
    let n = 0;
    (obj.students || []).forEach(function (s) {
      const all = Students.all();
      if (!all.some(function (x) { return x.sid === s.sid; })) { all.push(s); lset(LS.stu, all); n++; }
    });
    const seen = {}; const cur = this.all();
    cur.forEach(function (r) { seen[r.id] = 1; });
    (obj.records || []).forEach(function (r) { if (!seen[r.id]) { cur.push(r); n++; } });
    lset(LS.rec, cur);
    Object.keys(obj.practice || {}).forEach(function (sid) {
      const k = 'mzzk_prac_v1::' + sid;
      const old = lget(k, {}), inc = obj.practice[sid] || {};
      Object.keys(inc).forEach(function (q) { if (!old[q] || (inc[q].ts || 0) > (old[q].ts || 0)) old[q] = inc[q]; });
      lset(k, old);
    });
    Object.keys(obj.progress || {}).forEach(function (sid) {
      const k = 'mzzk_prog_v1::' + sid;
      lset(k, Object.assign(lget(k, {}), obj.progress[sid] || {}));
    });
    return n;
  }
};

/* ---------------- 文件下载 ---------------- */
function dl(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function stamp() {
  const d = new Date(), p = function (x) { return (x < 10 ? '0' : '') + x; };
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
}

/* ===========================================================
   入口与角色切换
   =========================================================== */
const Portal = {
  boot: function () {
    /* 顶栏按钮按角色显隐 */
    this.applyChrome();
    this.renderGate();
    go('gate');
  },

  /* 顶栏：入口页时隐藏全部功能键 */
  applyChrome: function () {
    const onGate = S.view === 'gate';
    ['mode-practice', 'mode-exam', 'btn-audio', 'btn-wrong', 'btn-know', 'btn-home', 'btn-prac']
      .forEach(function (id) { const b = document.getElementById(id); if (b) b.style.display = onGate ? 'none' : ''; });
    const t = document.getElementById('btn-role');
    if (t) {
      t.style.display = onGate ? 'none' : '';
      t.textContent = window.ROLE === 'teacher' ? '教师端' : ((window.CUR && CUR.name) || '学生') + ' · 切换';
    }
    const sub = document.getElementById('logo-sub');
    if (sub) sub.textContent = window.ROLE === 'teacher' ? '教师端 · 学情数据看板' : '湖南文艺版《艺术·音乐》五册教材 · 10 套卷 + 2000 题练习库';
  },

  renderGate: function () {
    const box = $('#gate-students');
    const all = Students.all().sort(function (a, b) { return (b.last || 0) - (a.last || 0); });
    box.innerHTML = all.length
      ? '<div class="glabel">最近使用（点击直接进入）</div><div class="chips">' +
      all.slice(0, 12).map(function (s) {
        return '<button class="chip" data-sid="' + esc(s.sid) + '">' + esc(s.name) + '<small>' + esc(s.cls || '未填班级') + '</small></button>';
      }).join('') + '</div>'
      : '<div class="glabel muted">还没有学生记录，先在左侧填写姓名与班级。</div>';
    $$('#gate-students .chip').forEach(function (b) {
      b.onclick = function () {
        const s = Students.find(b.dataset.sid);
        if (!s) return;
        window.CUR = { sid: s.sid, name: s.name, cls: s.cls };
        window.ROLE = 'student';
        Portal.enterStudent();
      };
    });
    const n = Students.all().length;
    const rn = Records.all().length;
    const gs = $('#gate-stat');
    if (gs) gs.innerHTML = '<div>已建档学生<b>' + n + '</b></div><div>答题记录<b>' + rn + '</b></div><div>练习题库<b>' + (typeof QBANK !== 'undefined' ? QBANK.length : 0) + ' 题</b></div>';
  },

  enterStudent: function () {
    window.ROLE = 'student';
    this.applyChrome();
    const sb = $('#stu-bar');
    if (sb) sb.innerHTML = '<div class="card pad stubar"><span class="tag blue">当前学生</span><b>' + esc(CUR.name) + '</b>' +
      '<span class="muted">' + esc(CUR.cls || '未填班级') + '</span>' +
      '<span class="muted" style="margin-left:auto">练习进度与错题本都按这个姓名单独保存</span></div>';
    renderHome();
    if (window.Prac) Prac.renderEntry();
    go('home');
    toast('欢迎，' + CUR.name + '！练习进度已按你的姓名单独保存');
  },

  enterTeacher: function () {
    window.ROLE = 'teacher';
    this.applyChrome();
    if (window.Dash) Dash.render();
    go('teach');
  }
};

/* ---------------- 入口页事件绑定 ---------------- */
document.addEventListener('DOMContentLoaded', function () {
  /* 学生：进入 */
  const bIn = $('#gate-enter');
  if (bIn) bIn.onclick = function () {
    const name = $('#gate-name').value.trim(), cls = $('#gate-class').value.trim();
    const s = Students.upsert(name, cls);
    if (!s) return;
    window.CUR = s;
    Portal.enterStudent();
  };
  const enter = function (e) { if (e.key === 'Enter') bIn && bIn.click(); };
  ['#gate-name', '#gate-class'].forEach(function (id) { const el = $(id); if (el) el.addEventListener('keydown', enter); });

  /* 教师：登录 */
  const bT = $('#gate-teach');
  if (bT) bT.onclick = function () {
    const u = ($('#gate-user').value || '').trim(), p = ($('#gate-pass').value || '').trim();
    if (u === 'jsd' && p === '123456') {
      sessionStorage.setItem(LS.teach, '1');
      Portal.enterTeacher();
    } else {
      const e = $('#gate-err');
      if (e) { e.textContent = '账号或密码不正确'; e.style.display = ''; }
      const f = $('#gate-pass'); if (f) f.value = '';
    }
  };
  const gp = $('#gate-pass');
  if (gp) gp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && bT) bT.click(); });

  /* 切换角色 */
  const br = $('#btn-role');
  if (br) br.onclick = function () {
    sessionStorage.removeItem(LS.teach);
    window.ROLE = null; window.CUR = null;
    Portal.applyChrome(); Portal.renderGate(); go('gate');
  };

  /* 学生端：导出 / 导入自己的成绩包 */
  const se = $('#stu-export');
  if (se) se.onclick = function () {
    if (!window.CUR) { toast('请先填写姓名进入'); return; }
    const pack = Records.myPack(CUR.sid);
    dl(new Blob([JSON.stringify(pack)], { type: 'application/json' }), '成绩包-' + CUR.name + '-' + stamp() + '.json');
    toast('已导出，把文件发给老师即可');
  };
  const si = $('#stu-import'), sfi = $('#stu-fi');
  if (si && sfi) {
    si.onclick = function () { sfi.click(); };
    sfi.onchange = function (e) {
      const f = e.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = function () {
        try { const n = Records.unpack(JSON.parse(rd.result)); toast('已合并 ' + n + ' 条记录'); renderHome(); if (window.Prac) Prac.renderEntry(); }
        catch (err) { alert('文件解析失败：' + err.message); }
      };
      rd.readAsText(f);
      e.target.value = '';
    };
  }

  /* 自动恢复教师登录态 */
  if (sessionStorage.getItem(LS.teach) === '1') {
    window.ROLE = 'teacher';
    Portal.applyChrome();
    if (window.Dash) Dash.render();
    go('teach');
  }
});

/* 导出到 window（顶层 const 不会自动挂载） */
window.Portal = Portal; window.Records = Records; window.Record = Records; window.Students = Students;
