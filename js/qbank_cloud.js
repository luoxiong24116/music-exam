/* =============================================================================
   云端题库加载器（学生端 / 教师端共用）
   依赖：js/qbank.js（老题库 GROUPS/QBANK 已就绪）、js/cloud.js（DB 云端接口）

   作用：
     1) 页面加载时从云端 qbank_banks 拉取「已上线」的题库（data.groups / data.bank），
        追加进 GROUPS / QBANK —— 教师在教师端发布/上下线题库后，学生刷新即生效，
        不需要重新部署网站，也不依赖任何人的 WorkBuddy 账号。
     2) 老题库（js/qbank.js）保持不动；云端请求失败时自动加载本地 js/newbank.js 兜底，
        离线或云端故障时新题库仍可用。
     3) 支持云端素材：题库数据里的路径以 casset/<题库标识>/<原路径> 开头时，
        从云端 qbank_assets 分片取回，按需生成 blob URL 供题图 / 音频使用。
   ========================================================================== */
(function () {
  var PREFIX = 'casset/';
  var state = { loaded: false, usedFallback: false, banks: [], addedGroupIds: [], addedBankIds: [] };
  var baseGroupIds = {}, baseBankIds = {};
  var assetCache = {}, assetPending = {};

  /* 记录老题库（静态）自带 id，供教师端发布新题库时查重 */
  try {
    (window.GROUPS || []).forEach(function (g) { if (g && g.id) baseGroupIds[g.id] = 1; });
    (window.QBANK || []).forEach(function (q) { if (q && q.id) baseBankIds[q.id] = 1; });
  } catch (e) {}

  function timeout(p, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, ms);
      p.then(function (v) { if (done) return; done = true; clearTimeout(t); resolve(v); },
             function (e) { if (done) return; done = true; clearTimeout(t); reject(e); });
    });
  }

  /* 从云端拉取已上线题库（active=1），失败时 reject 以便走兜底 */
  function fetchActive() {
    if (typeof cloudInit !== 'function' || !cloudInit()) return Promise.reject(new Error('cloud unavailable'));
    var c = cloudInit();
    return c.database.from('qbank_banks').select('bkey,title,ver,active,meta,data,updated_at')
      .eq('active', 1).order('bkey', { ascending: true })
      .then(function (r) {
        if (!r || r.error) throw new Error((r && r.error && (r.error.message || r.error)) || 'query failed');
        return r.data || [];
      });
  }

  function removeAdded() {
    var G = window.GROUPS, Q = window.QBANK;
    if (G && state.addedGroupIds.length) {
      var sg = {}; state.addedGroupIds.forEach(function (id) { sg[id] = 1; });
      for (var i = G.length - 1; i >= 0; i--) if (G[i] && sg[G[i].id]) G.splice(i, 1);
    }
    if (Q && state.addedBankIds.length) {
      var sq = {}; state.addedBankIds.forEach(function (id) { sq[id] = 1; });
      for (var j = Q.length - 1; j >= 0; j--) if (Q[j] && sq[Q[j].id]) Q.splice(j, 1);
    }
    state.addedGroupIds = []; state.addedBankIds = [];
  }

  function applyBanks(rows) {
    removeAdded();
    rows = rows || [];
    rows.forEach(function (row) {
      var d = row.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = {}; } }
      d = d || {};
      (d.groups || []).forEach(function (g) {
        if (g && g.id) { window.GROUPS.push(g); state.addedGroupIds.push(g.id); }
      });
      (d.bank || []).forEach(function (q) {
        if (q && q.id) { window.QBANK.push(q); state.addedBankIds.push(q.id); }
      });
    });
    state.banks = rows;
    state.loaded = true;
  }

  /* 云端不可用时加载本地静态新题库兜底（newbank.js 自带 IIFE 并入 GROUPS/QBANK） */
  function loadFallback() {
    return new Promise(function (resolve) {
      if (typeof window.NEWGROUPS !== 'undefined' && typeof window.NEWBANK !== 'undefined') {
        state.usedFallback = true;
        resolve({ ok: false, fallback: 'inline' });
        return;
      }
      var s = document.createElement('script');
      s.src = 'js/newbank.js?v=20261228b';
      s.onload = function () { state.usedFallback = true; resolve({ ok: false, fallback: 'script' }); };
      s.onerror = function () { state.usedFallback = true; resolve({ ok: false, fallback: 'none' }); };
      document.head.appendChild(s);
    });
  }

  function loadInitial() {
    return timeout(fetchActive(), 4500).then(function (rows) {
      state.usedFallback = false;
      applyBanks(rows);
      return { ok: true, banks: rows };
    }).catch(function (err) {
      try { console.warn('[云端题库] 拉取失败，使用本地兜底：', (err && err.message) || err); } catch (e) {}
      return loadFallback();
    });
  }

  /* 教师端发布/上下线后刷新内存中的云端题库，并同步 GROUPS/QBANK */
  function reload() {
    return fetchActive().then(function (rows) {
      state.usedFallback = false;
      applyBanks(rows);
      return state.banks;
    });
  }

  /* ---------- 云端素材 ---------- */
  function isAsset(p) { return typeof p === 'string' && p.indexOf(PREFIX) === 0; }
  function parseAsset(p) {
    if (!isAsset(p)) return null;
    var rest = p.slice(PREFIX.length), i = rest.indexOf('/');
    if (i <= 0 || i >= rest.length - 1) return null;
    return { bank: rest.slice(0, i), inner: rest.slice(i + 1) };
  }
  function guessMime(path) {
    var m = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(String(path || ''));
    var ext = m ? m[1].toLowerCase() : '';
    var map = {
      mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac',
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
      svg: 'image/svg+xml', json: 'application/json'
    };
    return map[ext] || 'application/octet-stream';
  }
  function b64ToBytes(b64) {
    var bin = atob(String(b64 || '')), n = bin.length, out = new Uint8Array(n);
    for (var i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function assetUrl(path) {
    if (!isAsset(path)) return Promise.resolve(path);
    if (assetCache[path]) return Promise.resolve(assetCache[path]);
    if (assetPending[path]) return assetPending[path];
    var inf = parseAsset(path);
    if (!inf || typeof DB === 'undefined' || !DB.cloudAssetChunks) return Promise.reject(new Error('bad asset'));
    var p = DB.cloudAssetChunks(inf.bank, inf.inner).then(function (rows) {
      if (!rows || !rows.length) throw new Error('missing asset ' + path);
      rows.sort(function (a, b) { return (a.idx || 0) - (b.idx || 0); });
      var parts = [], total = 0;
      rows.forEach(function (r) { var a = b64ToBytes(r.chunk || ''); parts.push(a); total += a.length; });
      var all = new Uint8Array(total), off = 0;
      parts.forEach(function (a) { all.set(a, off); off += a.length; });
      var mime = (rows[0] && rows[0].mime) || guessMime(inf.inner);
      var url = URL.createObjectURL(new Blob([all], { type: mime }));
      assetCache[path] = url;
      delete assetPending[path];
      return url;
    }).catch(function (e) { delete assetPending[path]; throw e; });
    assetPending[path] = p;
    return p;
  }

  /* 把容器内带 data-casset 的 <img>/<audio> 异步填上真实 blob 地址 */
  function hydrate(root) {
    if (!root || !root.querySelectorAll) return;
    var imgs = root.querySelectorAll('img[data-casset]');
    Array.prototype.forEach.call(imgs, function (img) {
      if (img.__qbHyd) return;
      img.__qbHyd = 1;
      var path = img.getAttribute('data-casset');
      assetUrl(path).then(function (url) {
        img.src = url;
      }).catch(function () {
        var wrap = img.parentNode;
        if (wrap && wrap.classList && wrap.classList.contains('qimg')) {
          wrap.innerHTML = '<div class="cap">题图加载失败，请检查网络后刷新</div>';
        } else { img.alt = '图片加载失败'; }
      });
    });
    var aus = root.querySelectorAll('audio[data-casset]');
    Array.prototype.forEach.call(aus, function (au) {
      if (au.__qbHyd) return;
      au.__qbHyd = 1;
      var path = au.getAttribute('data-casset');
      assetUrl(path).then(function (url) {
        if (!au.getAttribute('src')) { au.src = url; try { au.load(); } catch (e) {} }
      }).catch(function () {
        var s = document.getElementById('auCnt');
        if (s) s.textContent = '音频加载失败（文件缺失或断网）';
      });
    });
  }

  window.QBCLOUD = {
    ready: loadInitial(),
    reload: reload,
    banks: function () { return state.banks; },
    isFallback: function () { return state.usedFallback; },
    base: { groups: baseGroupIds, bank: baseBankIds },
    isAsset: isAsset,
    parseAsset: parseAsset,
    guessMime: guessMime,
    assetUrl: assetUrl,
    hydrate: hydrate
  };
})();
