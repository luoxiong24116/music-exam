/* =============================================================================
   共享云端数据层（学生端 / 教师端共用）
   依赖：WorkBuddyCloud CDN SDK
   ========================================================================== */
/* 云端题库写入令牌（仅教师端发布/上下线/删除题库使用；学生端即使看到也无法改题库） */
var QBANK_BANK_TOKEN = 'qbk_766581325eac86244a9a206b4be91df9';

var PUBLIC_CONFIG = {
  endpoint: 'https://music-exam-24321.app.workbuddy.host',
  publishableKey: 'wbpk_j9xIitf0fu2Te1TKVMpTEU_q3Zn48nXQO8ryo4CM4G1Wl9OYuvoBaYs',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth'
};

/* ---------- 学生登录密码（SHA-256 哈希，无盐） ---------- */
var DEFAULT_PWD = '12345678';
function hashPwd(p) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(p))).then(function (b) {
    return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  });
}

var cloud = null;
function cloudInit() {
  if (cloud) return cloud;
  if (typeof WorkBuddyCloud === 'undefined') { cloud = null; return null; }
  cloud = WorkBuddyCloud.createWorkBuddyCloud({
    endpoint: PUBLIC_CONFIG.endpoint,
    oauthRelayBaseUrl: PUBLIC_CONFIG.oauthRelayBaseUrl,
    publishableKey: PUBLIC_CONFIG.publishableKey
  });
  return cloud;
}

var DB = {
  ok: function () { return !!cloudInit(); },

  /* ---------- 学生名单 ---------- */
  students: function (opt) {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    opt = opt || {};
    var q = c.database.from('students').select('sid,name,cls,school,pwd_hash,must_change,pace_exempt,cheat_flag,rapid_flag,lock_flag,lock_reason,lock_at').order('school').order('cls').order('sid');
    if (opt.cls) q = q.eq('cls', opt.cls);
    if (opt.school) q = q.eq('school', opt.school);
    return q.then(function (r) { return r.error ? [] : (r.data || []); });
  },
  addStudent: function (name, cls, school) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    var sid = String(cls).replace(/\D/g, '') + '_' + Date.now().toString(36).slice(-5);
    return c.database.from('students').insert({ sid: sid, name: name, cls: cls, school: school || '' }).select()
      .then(function (r) { return r.error ? null : (r.data && r.data[0]) || null; });
  },
  addStudents: function (list) {
    var c = cloudInit(); if (!c) return Promise.resolve(0);
    var rows = list.map(function (x, i) {
      return { sid: String(x.cls).replace(/\D/g, '') + '_n' + Date.now().toString(36) + i, name: x.name, cls: x.cls, school: x.school || '' };
    });
    return c.database.from('students').upsert(rows, { onConflict: 'sid' }).select()
      .then(function (r) { return r.error ? 0 : (r.data || []).length; });
  },
  delStudent: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('students').delete().eq('sid', sid).then(function (r) { return !r.error; });
  },

  /* ---------- 疑似秒答：删除秒答场次 + 永久解除倒计时豁免 ---------- */
  /* 学生端查询某学生的倒计时豁免标记 */
  paceExempt: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('students').select('pace_exempt').eq('sid', sid)
      .then(function (r) { return r.error ? false : !!((r.data && r.data[0]) && r.data[0].pace_exempt); });
  },
  /* 设置某学生的倒计时豁免（删除秒答记录后调用，永久生效） */
  setPaceExempt: function (sid, flag) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('students').update({ pace_exempt: flag ? 1 : 0 }).eq('sid', sid)
      .then(function (r) { return !r.error; });
  },

  /* ---------- 教师手动标记：作弊 / 快速刷题 ---------- */
  /* 查询某学生的作弊/快速刷题标记（学生端联动用） */
  flagsOf: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve({ cheat: false, rapid: false, locked: false, reason: '', at: '' });
    return c.database.from('students').select('cheat_flag,rapid_flag,lock_flag,lock_reason,lock_at').eq('sid', sid)
      .then(function (r) {
        var row = (r.data && r.data[0]) || {};
        return { cheat: !!row.cheat_flag, rapid: !!row.rapid_flag, locked: !!row.lock_flag, reason: row.lock_reason || '', at: row.lock_at || '' };
      });
  },
  /* 教师设置某学生的作弊 / 快速刷题标记（可单独设置任一项） */
  setFlags: function (sid, cheat, rapid) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    var row = {};
    if (cheat !== null && cheat !== undefined) row.cheat_flag = cheat ? 1 : 0;
    if (rapid !== null && rapid !== undefined) row.rapid_flag = rapid ? 1 : 0;
    if (!Object.keys(row).length) return Promise.resolve(false);
    return c.database.from('students').update(row).eq('sid', sid)
      .then(function (r) { return !r.error; });
  },

  /* ---------- 防作弊自动锁定（0.1 秒内连续作答两道题） ---------- */
  /* 学生端检测到异常后调用：只写入锁定字段（不动教师标记），锁定后强制倒计时且不可豁免 */
  setLock: function (sid, reason) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('students').update({
      lock_flag: 1,
      lock_reason: String(reason || '0.1 秒内连续作答 2 题'),
      lock_at: new Date().toISOString()
    }).eq('sid', sid).then(function (r) { return !r.error; });
  },
  /* 教师端解除锁定并取消倒计时（仅教师端调用）：清空自动锁定与全部手动标记，并设置永久倒计时豁免 */
  cancelLock: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('students').update({
      lock_flag: 0, lock_reason: '', lock_at: '',
      cheat_flag: 0, rapid_flag: 0, pace_exempt: 1
    }).eq('sid', sid).then(function (r) { return !r.error; });
  },

  /* ---------- 上传题库压缩包中转（教师端拖入 zip → 分片存云端 → AI 读取分析） ---------- */
  uploadChunk: function (row) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('qbank_uploads').insert(row).then(function (r) { return !r.error; });
  },
  uploadBatches: function () {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    return c.database.from('qbank_uploads').select('batch,name,size,idx,total,created_at').order('created_at', { ascending: false })
      .then(function (r) { return r.error ? [] : (r.data || []); });
  },

  /* ---------- 云端题库（教师端发布 / 学生端加载，无需重新部署） ----------
     数据表：qbank_banks（题库，data={groups,bank}）/ qbank_assets（云端素材分片）
     读：匿名只读；写：走带令牌的 SECURITY DEFINER RPC，学生端无法改写题库。 */
  cloudBanks: function (opt) {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    opt = opt || {};
    var q = c.database.from('qbank_banks').select('bkey,title,ver,active,meta,data,updated_at').order('updated_at', { ascending: false });
    if (opt.activeOnly) q = q.eq('active', 1);
    return q.then(function (r) { return r.error ? [] : (r.data || []); });
  },
  cloudBanksList: function () {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    return c.database.from('qbank_banks').select('bkey,title,ver,active,meta,updated_at').order('updated_at', { ascending: false })
      .then(function (r) { return r.error ? [] : (r.data || []); });
  },
  saveCloudBank: function (o) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.rpc('qbank_save_bank', {
      p_key: o.bkey, p_title: o.title || '', p_ver: o.ver || '', p_data: o.data || {},
      p_meta: o.meta || {}, p_active: o.active ? 1 : 0, p_token: QBANK_BANK_TOKEN
    }).then(function (r) { return !(r && r.error); }).catch(function () { return false; });
  },
  setCloudBankActive: function (bkey, on) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.rpc('qbank_set_active', {
      p_key: bkey, p_active: on ? 1 : 0, p_token: QBANK_BANK_TOKEN
    }).then(function (r) { return !(r && r.error); }).catch(function () { return false; });
  },
  deleteCloudBank: function (bkey) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.rpc('qbank_delete_bank', { p_key: bkey, p_token: QBANK_BANK_TOKEN })
      .then(function (r) { return !(r && r.error); }).catch(function () { return false; });
  },
  cloudAssetPut: function (o) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.rpc('qbank_asset_put', {
      p_bank: o.bank, p_path: o.path, p_idx: o.idx || 0, p_chunks: o.chunks || 1,
      p_size: o.size || 0, p_mime: o.mime || '', p_chunk: o.chunk || '', p_token: QBANK_BANK_TOKEN
    }).then(function (r) { return !(r && r.error); }).catch(function () { return false; });
  },
  cloudAssetClear: function (bank) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.rpc('qbank_asset_clear', { p_bank: bank, p_token: QBANK_BANK_TOKEN })
      .then(function (r) { return !(r && r.error); }).catch(function () { return false; });
  },
  cloudAssetChunks: function (bank, path) {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    return c.database.from('qbank_assets').select('idx,chunk,mime,chunks,size').eq('bank', bank).eq('path', path)
      .order('idx', { ascending: true }).limit(2000)
      .then(function (r) { return r.error ? [] : (r.data || []); });
  },

  /* ---------- 全局设置：快速刷题判定秒数阈值（追加式，取最新） ---------- */
  getSetting: function (k, def) {
    var c = cloudInit(); if (!c) return Promise.resolve(def);
    return c.database.from('exam_settings').select('v').eq('k', k).order('id', { ascending: false }).limit(1)
      .then(function (r) {
        var row = (r.data && r.data[0]);
        return row ? row.v : def;
      });
  },
  setSetting: function (k, v) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('exam_settings').insert({ k: k, v: String(v) })
      .then(function (r) { return !r.error; });
  },
  /* 删除某学生的全部「秒答」场次记录：题数>=5 且平均每题<=3秒，或 used=0 */
  delFastRecords: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve(0);
    /* 先取回该生全部记录（含主键 id），按判定口径筛出秒答场次，再按 id 逐个删除 */
    return c.database.from('records').select('id,done_at,total,used').eq('sid', sid).limit(50000)
      .then(function (r) {
        if (r.error) return 0;
        var rows = (r.data || []).filter(function (x) {
          var t = Number(x.total) || 0, u = Number(x.used);
          return t >= 5 && isFinite(u) && u >= 0 && (u / t) <= 3;   /* 与 pacing.isFast 同口径 */
        });
        if (!rows.length) return 0;
        /* 用主键 id 精准删除 */
        var chain = Promise.resolve(0);
        rows.forEach(function (x) {
          chain = chain.then(function (n) {
            return c.database.from('records').delete().eq('id', x.id)
              .then(function (dr) { return n + (dr.error ? 0 : 1); });
          });
        });
        return chain;
      });
  },

  /* ---------- 学生登录密码 ---------- */
  studentAuth: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.from('students').select('sid,pwd_hash,must_change').eq('sid', sid)
      .then(function (r) { return r.error ? null : ((r.data && r.data[0]) || null); });
  },
  setPassword: function (sid, hash) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('students').update({ pwd_hash: hash, must_change: false }).eq('sid', sid)
      .then(function (r) { return !r.error; });
  },
  resetPassword: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return hashPwd(DEFAULT_PWD).then(function (h) {
      return c.database.from('students').update({ pwd_hash: h, must_change: true }).eq('sid', sid)
        .then(function (r) { return !r.error; });
    });
  },

  /* ---------- 学情统计快照（存档） ----------
     每次存档把当前账号可见的全体学生统计快照写入一行；快照只做留痕/查看/对比，
     不参与任何判分或排名，也不反向改写原始作答记录。按 owner(账号)/school 隔离。 */
  saveSnapshot: function (o) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.from('stat_snapshots').insert({
      owner: o.owner || '', school: o.school || '', kind: o.kind || 'manual',
      note: o.note || '', student_count: o.student_count || 0,
      total_q: o.total_q || 0, total_ok: o.total_ok || 0,
      payload: o.payload || []
    }).select().then(function (r) { return r.error ? null : ((r.data && r.data[0]) || null); });
  },
  snapshots: function (opt) {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    opt = opt || {};
    var q = c.database.from('stat_snapshots')
      .select('id,snap_at,owner,school,kind,note,student_count,total_q,total_ok,payload')
      .order('snap_at', { ascending: false }).limit(opt.limit || 100);
    if (opt.school) q = q.eq('school', opt.school);
    if (opt.owner) q = q.eq('owner', opt.owner);
    return q.then(function (r) { return r.error ? [] : (r.data || []); });
  },
  delSnapshot: function (id) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('stat_snapshots').delete().eq('id', id)
      .then(function (r) { return !r.error; });
  },

  /* ---------- 成绩记录 ---------- */
  addRecord: function (rec) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.from('records').insert(rec).select()
      .then(function (r) { return r.error ? null : (r.data && r.data[0]) || null; });
  },
  /* 全量分页拉取（每页 1000 行，带唯一键排序防漂移）；PK 统计与总合格率同口径 */
  recordsAll: function (opt) {
    opt = opt || {};
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    var PAGE = 1000, out = [];
    function step(from) {
      var q = c.database.from('records').select('*')
        .order('done_at', { ascending: false }).order('id', { ascending: false })
        .range(from, from + PAGE - 1);
      if (opt.sid) q = q.eq('sid', opt.sid);
      if (opt.cls) q = q.eq('cls', opt.cls);
      if (opt.kind) q = q.eq('kind', opt.kind);
      return q.then(function (r) {
        if (r.error) return out;
        var rows = r.data || [];
        out = out.concat(rows);
        if (rows.length < PAGE) return out;
        return step(from + PAGE);
      });
    }
    return step(0);
  },
  /* 成绩记录（单次上限，兼容旧调用） */
  records: function (opt) {
    opt = opt || {};
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    var q = c.database.from('records').select('*').order('done_at', { ascending: false }).limit(opt.limit || 50000);
    if (opt.sid) q = q.eq('sid', opt.sid);
    if (opt.cls) q = q.eq('cls', opt.cls);
    if (opt.kind) q = q.eq('kind', opt.kind);
    return q.then(function (r) { return r.error ? [] : (r.data || []); });
  },

  /* ---------- 练习进度 ---------- */
  markPractice: function (sid, items) {
    /* items: [{qid, ok, ok_cnt}] —— 批量写入；ok_cnt 为累计答对次数（答对2次移出错题集） */
    var c = cloudInit(); if (!c) return Promise.resolve(0);
    if (!items.length) return Promise.resolve(0);
    var rows = items.map(function (x) {
      return { sid: sid, qid: x.qid, ok: x.ok ? 1 : 0, ok_cnt: Number(x.ok_cnt) || 0 };
    });
    return c.database.from('practice').upsert(rows, { onConflict: 'sid,qid' })
      .then(function (r) { return r.error ? 0 : rows.length; });
  },
  practice: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    return c.database.from('practice').select('qid,ok,ok_cnt,ts').eq('sid', sid).limit(20000)
      .then(function (r) { return r.error ? [] : (r.data || []); });
  },
  /* 本地兜底进度（断网时仍可练习，联网后补传） */
  localKey: function (sid) { return 'mzzk_prac_' + sid; },
  localGet: function (sid) {
    try { return JSON.parse(localStorage.getItem(DB.localKey(sid)) || '{}'); } catch (e) { return {}; }
  },
  localSet: function (sid, obj) {
    try { localStorage.setItem(DB.localKey(sid), JSON.stringify(obj)); } catch (e) {}
  },

  /* ---------- 统考 / 模拟卷下发 ---------- */
  exams: function () {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    return c.database.from('exams').select('*').order('created_at', { ascending: false }).limit(50)
      .then(function (r) { return r.error ? [] : (r.data || []); });
  },
  createExam: function (e) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.from('exams').insert(e).select().then(function (r) { return r.error ? null : r.data[0]; });
  },
  delExam: function (eid) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('exams').delete().eq('eid', eid).then(function (r) { return !r.error; });
  },

  /* ---------- 模拟卷在线编辑（教师端保存 / 学生端读取） ---------- */
  papers: function () {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    return c.database.from('papers').select('pid,data,title,updated_at').limit(100)
      .then(function (r) { return r.error ? [] : (r.data || []); });
  },
  savePaper: function (p) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('papers').upsert({ pid: p.id, data: p, title: p.title || '' }, { onConflict: 'pid' })
      .then(function (r) { return !r.error; });
  },
  delPaper: function (pid) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('papers').delete().eq('pid', pid).then(function (r) { return !r.error; });
  },

  /* =====================================================================
     宠物成长 / 好友 PK
     ===================================================================== */
  /* 读单个宠物档案 */
  pet: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.from('pets').select('*').eq('sid', sid)
      .then(function (r) { return r.error ? null : ((r.data && r.data[0]) || null); });
  },
  /* 建档（已存在则忽略错误，返回 false 表示已存在） */
  ensurePet: function (o) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('pets').insert({
      sid: o.sid, name: o.name || '', cls: o.cls || '',
      species: o.species || '', exp: 0, coins: 0, stage: 0
    }).select().then(function (r) { return !r.error && !!(r.data && r.data.length); });
  },
  /* 选宠物物种 */
  chooseSpecies: function (sid, species) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('pets').update({ species: species }).eq('sid', sid)
      .then(function (r) { return !r.error; });
  },
  /* 经验/积分唯一写入口（原子 + 幂等，走 RPC） */
  applyRewards: function (o) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.rpc('pet_apply', {
      p_txid: o.txid, p_sid: o.sid, p_d_exp: o.dExp || 0, p_d_coins: o.dCoins || 0,
      p_kind: o.kind || 'quiz', p_correct: o.correct || 0, p_pk_result: o.pkResult || null,
      p_d_aff: o.dAff || 0, p_d_total: o.dTotal || 0
    }).then(function (r) { return r.error ? null : r.data; });
  },
  /* 里程碑 / 亲密度 / 每日进度 持久化（纯展示字段，直接 update） */
  setMilestones: function (sid, milestones, affection, dailyCount, dailyDate, affDate) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    var row = {
      milestones: milestones || [], affection: affection || 0,
      daily_count: dailyCount || 0, daily_date: dailyDate || ''
    };
    if (affDate !== undefined) row.aff_date = affDate || '';
    return c.database.from('pets').update(row).eq('sid', sid).then(function (r) { return !r.error; });
  },
  /* 打卡：更新连续天数与日期（经验增量用 applyRewards 另调，这里只改日期字段） */
  setCheckin: function (sid, days, total, today, dExp, txid) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    var q = c.database.from('pets').update({
      checkin_days: days, checkin_total: total, last_checkin: today
    }).eq('sid', sid).select();
    return q.then(function (r) {
      if (r.error) return null;
      if (dExp && txid) {
        return DB.applyRewards({ txid: txid, sid: sid, dExp: dExp, dCoins: 0, kind: 'checkin', correct: 0 });
      }
      return (r.data && r.data[0]) || null;
    });
  },
  /* 徽章写入（纯展示） */
  setBadges: function (sid, badges) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('pets').update({ badges: badges }).eq('sid', sid)
      .then(function (r) { return !r.error; });
  },
  /* 排行榜：cls='' 取全部（教师端），否则按班过滤 */
  petsByClass: function (cls, limit) {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    var q = c.database.from('pets')
      .select('sid,name,cls,species,exp,coins,stage,correct_total,total_answered,practice_rounds,pk_quota,affection,checkin_days,pk_win,pk_lose,pk_draw,badges')
      .order('exp', { ascending: false }).limit(limit || 500);
    if (cls) q = q.eq('cls', cls);
    return q.then(function (r) { return r.error ? [] : (r.data || []); });
  },
  /* ---------- PK ---------- */
  createChallenge: function (row) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.from('challenges').insert(row).select()
      .then(function (r) { return r.error ? null : (r.data && r.data[0]) || null; });
  },
  challenge: function (cid) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.from('challenges').select('*').eq('cid', cid)
      .then(function (r) { return r.error ? null : ((r.data && r.data[0]) || null); });
  },
  inbox: function (sid, cls) {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    return c.database.from('challenges').select('*').eq('opponent_sid', sid)
      .order('created_at', { ascending: false }).limit(50)
      .then(function (r) {
        var list = r.error ? [] : (r.data || []);
        return cls ? list.filter(function (x) { return !x.cls || x.cls === cls; }) : list;
      });
  },
  myActive: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve([]);
    return c.database.from('challenges').select('*').eq('challenger_sid', sid)
      .order('created_at', { ascending: false }).limit(50)
      .then(function (r) { return r.error ? [] : (r.data || []); });
  },
  acceptChallenge: function (cid, qsB) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('challenges').update({
      status: 'playing', qs_b: qsB || [], accepted_at: new Date().toISOString(),
      hp_a: 100, hp_b: 100, turn: 'a', last_action_at: new Date().toISOString()
    }).eq('cid', cid).then(function (r) { return !r.error; });
  },
  rejectChallenge: function (cid) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.from('challenges').update({ status: 'rejected' }).eq('cid', cid)
      .then(function (r) { return !r.error; });
  },
  challengeFinish: function (cid, side, ans, correct, clientTxid) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.rpc('challenge_finish', {
      p_cid: cid, p_side: side, p_ans: ans, p_correct: correct, p_client_txid: clientTxid
    }).then(function (r) { return r.error ? null : r.data; });
  },
  /* 回合制实时对战：提交本题对错，服务端扣血 + 切换回合 + 判定胜负 */
  challengeTurn: function (cid, side, ok, qid) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.rpc('challenge_turn', {
      p_cid: cid, p_side: side, p_ok: !!ok, p_qid: qid || ''
    }).then(function (r) { return r.error ? null : r.data; });
  },
  /* 检测超时：轮到的一方久未行动则判其逃跑(负) */
  challengeTimeout: function (cid) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.rpc('challenge_timeout', { p_cid: cid })
      .then(function (r) { return r.error ? null : r.data; });
  },
  /* 自由练习交卷一次：轮数+1，每满2轮加1点PK额度 */
  practiceRound: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return c.database.rpc('practice_round', { p_sid: sid })
      .then(function (r) { return r.error ? null : r.data; });
  },
  /* 消耗1点PK额度（邀请方发起对战时调用），成功返回true */
  consumePkQuota: function (sid) {
    var c = cloudInit(); if (!c) return Promise.resolve(false);
    return c.database.rpc('consume_pk_quota', { p_sid: sid })
      .then(function (r) { return r.error ? false : (r.data === true || r.data === 'true'); });
  },
  /* 教师手动奖励 */
  rewardByTeacher: function (sid, dExp, dCoins, reason) {
    var c = cloudInit(); if (!c) return Promise.resolve(null);
    return DB.applyRewards({
      txid: 'teacher_' + sid + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      sid: sid, dExp: dExp || 0, dCoins: dCoins || 0, kind: 'teacher', correct: 0
    });
  }
};
window.DB = DB;
window.PUBLIC_CONFIG = PUBLIC_CONFIG;
