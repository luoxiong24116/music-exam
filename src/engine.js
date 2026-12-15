/* ===========================================================
   音频引擎
   1) Web Audio 合成：旋律 / 音色 / 节奏 / 力度速度对比 / 音程和弦
   2) 本地音频：audio 目录自动探测 + 手动导入（文件名模糊匹配曲目）
   =========================================================== */

/* ---------------- 基础 ---------------- */
let _ctx = null, _master = null;
function ac() {
  if (!_ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    _ctx = new AC();
    _master = _ctx.createGain();
    _master.gain.value = 0.85;
    _master.connect(_ctx.destination);
  }
  if (_ctx.state === 'suspended') _ctx.resume();
  return _ctx;
}
let _noise = null;
function noiseBuf() {
  const c = ac();
  if (_noise) return _noise;
  _noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = _noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return _noise;
}
function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

const SCALE_OFF = [0, 0, 2, 4, 5, 7, 9, 11];
function midiOf(note, tonic) {
  if (!note) return null;
  let d = note, oct = 0;
  while (d.slice(-1) === "'") { oct++; d = d.slice(0, -1); }
  while (d.slice(-1) === ',') { oct--; d = d.slice(0, -1); }
  const num = parseInt(d, 10);
  if (isNaN(num) || num <= 0) return null;
  return tonic + SCALE_OFF[num] + 12 * oct;
}
function parseSeq(seq) {
  return String(seq).trim().split(/\s+/).filter(Boolean).map(function (tk) {
    const p = tk.split(':');
    return { n: p[0], beat: p[1] ? parseFloat(p[1]) : 1 };
  });
}

/* ---------------- 单音合成 ---------------- */
function tone(midi, t0, dur, T, vol) {
  const c = ac();
  const g = c.createGain();
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = T.cutoff || 3000;
  g.connect(lp); lp.connect(_master);

  const a = T.attack, d = T.decay, s = T.sustain, r = T.release;
  const peak = Math.max(0.0001, vol);
  const gn = g.gain;
  gn.setValueAtTime(0.0001, t0);
  gn.linearRampToValueAtTime(peak, t0 + a);
  gn.linearRampToValueAtTime(Math.max(0.0001, peak * s), t0 + a + d);
  gn.setValueAtTime(Math.max(0.0001, peak * s), t0 + Math.max(a + d, dur));
  gn.exponentialRampToValueAtTime(0.0001, t0 + Math.max(a + d, dur) + r);

  if (T.wave === 'noise') {
    const src = c.createBufferSource();
    src.buffer = noiseBuf();
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.max(160, mtof(midi) * 2);
    bp.Q.value = 1.1;
    src.connect(bp); bp.connect(g);
    src.start(t0); src.stop(t0 + dur + r + 0.1);
    return;
  }
  const freq = mtof(midi);
  const specs = [];
  if (T.wave === 'piano') {
    specs.push({ type: 'sine', f: freq, g: 1 }, { type: 'triangle', f: freq * 2, g: .28 }, { type: 'sine', f: freq * 3, g: .1 });
  } else if (T.wave === 'voice') {
    specs.push({ type: 'sine', f: freq, g: 1 }, { type: 'sine', f: freq * 2, g: .22 }, { type: 'triangle', f: freq * 3, g: .06 });
  } else {
    specs.push({ type: T.wave, f: freq, g: 1 });
  }
  specs.forEach(function (sp) {
    const o = c.createOscillator();
    o.type = sp.type;
    o.frequency.value = sp.f;
    const og = c.createGain();
    og.gain.value = sp.g;
    o.connect(og); og.connect(g);
    if (T.vib > 0) {
      const lfo = c.createOscillator();
      lfo.frequency.value = T.vib;
      const la = c.createGain();
      la.gain.value = 6;
      lfo.connect(la); la.connect(o.detune);
      lfo.start(t0); lfo.stop(t0 + dur + r + 0.1);
    }
    o.start(t0); o.stop(t0 + dur + r + 0.1);
  });
}

/* ---------------- 播放序列 ---------------- */
function playSeq(notes, opts) {
  const c = ac();
  const T = opts.timbre, tempo = opts.tempo || 90, vol = opts.vol == null ? .5 : opts.vol;
  const spb = 60 / (tempo * (opts.rate || 1));
  let t = c.currentTime + 0.06;
  notes.forEach(function (nt) {
    const m = midiOf(nt.n, opts.tonic);
    const dur = nt.beat * spb;
    if (m != null) tone(m, t, Math.max(0.08, dur * 0.92), T, vol);
    t += dur;
  });
  return t - c.currentTime;
}

/* ---------------- 节奏型 ---------------- */
const RHY = {
  '2/4': { bars: 4, pat: [[0, 1], [0.5, .45], [1, .75], [1.5, .45]], name: '进行曲风 2/4' },
  '3/4': { bars: 4, pat: [[0, 1], [1, .5], [2, .5]], name: '圆舞曲风 3/4' },
  '4/4': { bars: 3, pat: [[0, 1], [1, .5], [2, .78], [3, .5]], name: '常见 4/4' },
  '6/8': { bars: 3, pat: [[0, 1], [0.5, .4], [1, .4], [1.5, .7], [2, .4], [2.5, .4]], name: '摇曳 6/8' }
};
function playRhythm(meter, bpm) {
  const R = RHY[meter] || RHY['2/4'];
  const drum = { name: '鼓', wave: 'noise', attack: .002, decay: .18, sustain: .02, release: .08, cutoff: 1200, vib: 0 };
  const c = ac();
  const spb = 60 / (bpm || 100);
  let t = c.currentTime + 0.06;
  const maxOff = Math.max.apply(null, R.pat.map(function (p) { return p[0]; })) + 1;
  for (let b = 0; b < R.bars; b++) {
    R.pat.forEach(function (p) {
      const strong = p[1] >= .7;
      tone(strong ? 40 : 52, t + p[0] * spb, 0.12, drum, .28 + .45 * p[1]);
    });
    t += maxOff * spb;
  }
  return t - c.currentTime;
}

/* ---------------- 对外播放接口 ---------------- */
const Player = {
  _stop: null,
  stop: function () {
    if (this._stop) { try { this._stop(); } catch (e) {} }
    this._stop = null;
  },
  /* 返回 Promise，在播放结束时 resolve；同时提供 onTick 用于画波形 */
  play: function (spec, cb) {
    this.stop();
    cb = cb || {};
    const self = this;
    /* 真实音频优先 */
    const real = spec.k === 'melody' ? Audio.match(MELODY[spec.id] ? MELODY[spec.id].n : '') : null;
    const dur = this._render(spec, real);
    if (cb.onStart) cb.onStart(real ? 'real' : 'synth');
    const t0 = Date.now();
    const iv = setInterval(function () {
      const p = Math.min(1, (Date.now() - t0) / (dur * 1000));
      if (cb.onTick) cb.onTick(p);
      if (p >= 1) { clearInterval(iv); self._stop = null; if (cb.onEnd) cb.onEnd(); }
    }, 60);
    this._stop = function () {
      clearInterval(iv);
      if (real) { try { real.pause(); real.currentTime = 0; } catch (e) {} }
      else { /* 合成音无法中断已排程的振荡器，静音处理 */ }
      if (cb.onEnd) cb.onEnd();
    };
    return dur;
  },
  _render: function (spec, realAudio) {
    const c = ac();
    if (spec.k === 'melody') {
      if (realAudio) {
        realAudio.currentTime = 0;
        realAudio.volume = 1;
        const p = realAudio.play();
        if (p && p.catch) p.catch(function () {});
        return Math.min(26, realAudio.duration && isFinite(realAudio.duration) ? realAudio.duration : 20) || 20;
      }
      const M = MELODY[spec.id];
      if (!M) return 0;
      const notes = parseSeq(M.seq);
      const d = playSeq(notes, { timbre: pickTimbre(M), tempo: M.tempo || 90, tonic: TONIC[M.tonic] || 60, vol: .5 });
      return d + .4;
    }
    if (spec.k === 'timbre') {
      const T = TIMBRES[spec.id];
      if (!T) return 0;
      if (T.group === '打击乐器') {
        const seq = '5:0.5 5:0.5 5:0.5 5:0.25 5:0.25 5:1 0:0.25 5:0.5 5:0.5 5:1.5';
        return playSeq(parseSeq(seq), { timbre: T, tempo: 92, tonic: 60, vol: .55 }) + .4;
      }
      const seq = '1:0.5 2:0.5 3:0.5 5:1 3:0.5 2:0.5 1:1 5,:0.5 1:0.5 2:0.5 3:1.5';
      return playSeq(parseSeq(seq), { timbre: T, tempo: 88, tonic: 62, vol: .5 }) + .4;
    }
    if (spec.k === 'rhythm') return playRhythm(spec.meter, spec.bpm) + .3;
    if (spec.k === 'cmp') {
      const M = MELODY[spec.id];
      if (!M) return 0;
      const notes = parseSeq(M.seq);
      const base = { timbre: pickTimbre(M), tempo: M.tempo || 90, tonic: TONIC[M.tonic] || 60, vol: .42 };
      const d1 = playSeq(notes, base);
      const mod = Object.assign({}, base);
      if (spec.mod === 'tempo') mod.rate = spec.val;
      if (spec.mod === 'dyn') mod.vol = base.vol * spec.val;
      /* 第二段延后播放：用 setTimeout 排程 */
      const lead = d1 + .55;
      setTimeout(function () { playSeq(notes, mod); }, lead * 1000);
      const d2 = (M.tempo ? 60 / M.tempo : .7) * notes.reduce(function (s, n) { return s + n.beat; }, 0) / (spec.mod === 'tempo' ? spec.val : 1);
      return lead + d2 + .5;
    }
    if (spec.k === 'interval') {
      const T = TIMBRES.piano;
      const base = 60;
      if (spec.together) {
        tone(base + spec.a, c.currentTime + .06, 1.5, T, .34);
        tone(base + spec.b, c.currentTime + .06, 1.5, T, .34);
        return 2.1;
      }
      tone(base + spec.a, c.currentTime + .06, .75, T, .36);
      tone(base + spec.b, c.currentTime + .06 + .95, .75, T, .36);
      return 2.3;
    }
    if (spec.k === 'chord') {
      const T = TIMBRES.piano;
      spec.notes.forEach(function (n) { tone(60 + n, c.currentTime + .06, 1.6, T, .3); });
      return 2.2;
    }
    return 0;
  }
};
function pickTimbre(M) {
  /* 依据曲目演奏形式挑选近似的合成音色 */
  const s = (SONGS.filter(function (x) { return x.n === M.n; })[0] || {});
  const f = s.f || '';
  if (s.g === '二胡曲' || f.indexOf('二胡') >= 0) return TIMBRES.erhu;
  if (s.g === '古筝曲' || f.indexOf('古筝') >= 0) return TIMBRES.guzheng;
  if (s.g === '琵琶武曲' || f.indexOf('琵琶') >= 0) return TIMBRES.pipa;
  if (f.indexOf('唢呐') >= 0) return TIMBRES.suona;
  if (f.indexOf('古琴') >= 0) return TIMBRES.piano;
  if (s.g === '协奏曲') return TIMBRES.violin;
  if (f.indexOf('男低音') >= 0) return TIMBRES.horn;
  if (f.indexOf('齐唱') >= 0 || f.indexOf('合唱') >= 0) return TIMBRES.voice;
  return TIMBRES.piano;
}

/* ===========================================================
   本地音频：匹配 / 导入 / 持久化
   =========================================================== */
const Audio = {
  map: {},        /* 曲名 -> {url, kind:'imported'|'dir', el} */
  imported: {},   /* 曲名 -> Blob（持久化用） */
  unmatched: [],  /* 未匹配到的文件名 */
  ready: false,

  norm: function (s) {
    return String(s || '')
      .replace(/\.[a-zA-Z0-9]{2,5}$/, '')
      .toLowerCase()
      .replace(/[《》〈〉「」『』\[\]【】()（）{}·・、,，。.。!！?？:：;；'"“”‘’\s\-_—~～+]+/g, '')
      .replace(/^[0-9]{1,3}/, '')
      .trim();
  },

  /* 曲目别名（含教材曲名、简写、册别前缀） */
  aliases: function () {
    if (this._al) return this._al;
    const self = this, m = {};
    function add(name, canon) {
      const k = self.norm(name);
      if (k && k.length >= 2) m[k] = canon;
    }
    SONGS.forEach(function (s) {
      add(s.n, s.n);
      const a = s.n.split(/[（(]/)[0].trim();
      if (a) add(a, s.n);
      const b = s.n.match(/[（(]([^）)]+)[）)]/);
      if (b) add(b[1], s.n);
      add(BOOKS[s.b] + s.n, s.n);
      add(BOOKS[s.b] + a, s.n);
    });
    Object.keys(MELODY).forEach(function (id) { add(MELODY[id].n, MELODY[id].n); });
    Object.keys(ALIAS_EXTRA).forEach(function (k) { add(k, ALIAS_EXTRA[k]); });
    this._al = m;
    return m;
  },

  matchName: function (fileName) {
    const al = this.aliases();
    const k = this.norm(fileName);
    if (!k) return null;
    if (al[k]) return al[k];
    /* 模糊：文件名包含曲名，或曲名包含文件名 */
    let best = null, bl = 0;
    Object.keys(al).forEach(function (key) {
      if (key.length < 3) return;
      if (k.indexOf(key) >= 0 || key.indexOf(k) >= 0) {
        if (key.length > bl) { bl = key.length; best = al[key]; }
      }
    });
    return best;
  },

  /* 从 audio 目录按候选相对路径自动探测（file:// 与 http 均可） */
  probe: function (songName, onDone) {
    if (this.map[songName]) { onDone && onDone(true); return; }
    const exts = ['mp3', 'm4a', 'wav', 'ogg'];
    const book = (SONGS.filter(function (s) { return s.n === songName; })[0] || {}).b;
    const names = [songName, songName.split(/[（(]/)[0].trim()];
    const dirs = ['audio/'];
    if (book) dirs.push('audio/' + BOOKS[book] + '/');
    const cands = [];
    names.forEach(function (n) {
      if (!n) return;
      dirs.forEach(function (d) { exts.forEach(function (e) { cands.push(d + n + '.' + e); }); });
    });
    tryNext(0);
    function tryNext(i) {
      if (i >= cands.length) { onDone && onDone(false); return; }
      const el = new window.Audio();
      let settled = false;
      const to = setTimeout(function () { if (!settled) { settled = true; el.src = ''; tryNext(i + 1); } }, 2600);
      el.addEventListener('canplay', function () {
        if (settled) return; settled = true; clearTimeout(to);
        Audio.map[songName] = { url: cands[i], kind: 'dir', el: el };
        onDone && onDone(true);
      });
      el.addEventListener('error', function () {
        if (settled) return; settled = true; clearTimeout(to); tryNext(i + 1);
      });
      el.preload = 'auto';
      el.src = cands[i];
      try { el.load(); } catch (e) { if (!settled) { settled = true; clearTimeout(to); tryNext(i + 1); } }
    }
  },

  /* 手动导入的文件：按文件名匹配 */
  ingest: function (files) {
    const self = this, res = { ok: [], fail: [] };
    Array.prototype.forEach.call(files, function (f) {
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(f.name)) return;
      const canon = self.matchName(f.name);
      if (!canon) { res.fail.push(f.name); return; }
      self.imported[canon] = f;
      const url = URL.createObjectURL(f);
      self.map[canon] = { url: url, kind: 'imported' };
      res.ok.push({ file: f.name, song: canon });
    });
    this.unmatched = res.fail.slice();
    this.persist();
    return res;
  },

  match: function (songName) {
    const m = this.map[songName];
    if (!m) return null;
    if (m.el) return m.el;
    const el = new window.Audio();
    el.preload = 'auto';
    el.src = m.url;
    m.el = el;
    return el;
  },
  has: function (songName) { return !!this.map[songName]; },

  /* ---------- IndexedDB 持久化（保存用户导入的文件） ---------- */
  _db: function () {
    return new Promise(function (res, rej) {
      const rq = indexedDB.open('mzzk_audio', 1);
      rq.onupgradeneeded = function (e) {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      };
      rq.onsuccess = function (e) { res(e.target.result); };
      rq.onerror = function () { rej('IndexedDB 不可用'); };
    });
  },
  persist: function () {
    const self = this;
    this._db().then(function (db) {
      const tx = db.transaction('files', 'readwrite');
      const st = tx.objectStore('files');
      Object.keys(self.imported).forEach(function (k) { st.put({ name: k, blob: self.imported[k] }, k); });
    }).catch(function () {});
  },
  restore: function () {
    const self = this;
    return this._db().then(function (db) {
      return new Promise(function (res) {
        const tx = db.transaction('files', 'readonly');
        const rq = tx.objectStore('files').openCursor();
        rq.onsuccess = function (e) {
          const cur = e.target.result;
          if (!cur) { res(Object.keys(self.imported).length); return; }
          self.imported[cur.value.name] = cur.value.blob;
          self.map[cur.value.name] = { url: URL.createObjectURL(cur.value.blob), kind: 'imported' };
          cur.continue();
        };
        rq.onerror = function () { res(0); };
      });
    }).catch(function () { return 0; });
  },
  clear: function () {
    const self = this;
    Object.keys(this.imported).forEach(function (k) { delete self.map[k]; });
    this.imported = {};
    this.unmatched = [];
    this._db().then(function (db) {
      db.transaction('files', 'readwrite').objectStore('files').clear();
    }).catch(function () {});
  }
};
