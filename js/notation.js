/* ===========================================================
   notation.js —— 零依赖 SVG 谱例渲染器（简谱 / 五线谱）
   纯前端单页应用：无构建工具、无外部库，仅生成 SVG 字符串。

   用法：
     Notation.jianpu({ key:'1=C', meter:'2/4', notes:[...], bars:[2,4], marks:[...] })
     Notation.staff ({ clef:'treble', meter:'4/4', notes:[...], bars:[...], marks:[...] })

   spec.notes[i]：{ p, d, oct, dot, rest, acc }
     p   —— 简谱 '1'..'7' / '0'；五线谱音名 'C4''D4'…（数字音名亦可）
     d   —— 时值：4 全音符 / 2 二分 / 1 四分 / 0.5 八分 / 0.25 十六分
     oct —— 八度偏移：0 中音，1 高音（头上加点），-1 低音（脚下加点）
     dot —— 附点    rest —— 休止符    acc —— '#' / 'b'（五线谱）

   spec.bars：[2,4] 表示在第 2 个、第 4 个音符之后画小节线
   spec.marks：[{ i:0, t:'accent' }, { i:2, t:'f' }, { i:0, t:'cresc', to:3 }]
     t 取值：accent tenuto staccato fermata | pp p mp mf f ff sf |
             cresc dim | tie slur | trill mordent grace breath
   =========================================================== */
var Notation = (function () {
  'use strict';

  var INK = '#1f2937';
  var FONT = 'system-ui, -apple-system, "PingFang SC", sans-serif';
  var STEP = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
  var DEG = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

  /* ---------------- 小工具 ---------------- */
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function num(v, d) { return isNum(v) ? v : d; }
  function dur(n) { var d = num(n && n.d, 1); return d > 0 ? d : 1; }
  function val(n) { var v = dur(n); return (n && n.dot) ? v * 1.5 : v; }
  function r2(v) { return Math.round(v * 10) / 10; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function txt(x, y, s, size, o) {
    o = o || {};
    return '<text x="' + r2(x) + '" y="' + r2(y) + '" font-size="' + size + '"' +
      ' text-anchor="' + (o.anchor || 'middle') + '"' +
      (o.italic ? ' font-style="italic"' : '') +
      ' font-weight="' + (o.weight || 600) + '" fill="' + (o.fill || INK) + '">' + esc(s) + '</text>';
  }
  function path(d, w, o) {
    o = o || {};
    return '<path d="' + d + '" fill="' + (o.fill || 'none') + '" stroke="' + (o.stroke || INK) + '"' +
      ' stroke-width="' + (w || 1.6) + '"' +
      (o.cap === false ? '' : ' stroke-linecap="round"') +
      (o.join === false ? '' : ' stroke-linejoin="round"') + '/>';
  }
  function line(x1, y1, x2, y2, w) {
    return '<line x1="' + r2(x1) + '" y1="' + r2(y1) + '" x2="' + r2(x2) + '" y2="' + r2(y2) +
      '" stroke="' + INK + '" stroke-width="' + (w || 1.4) + '" stroke-linecap="round"/>';
  }
  function dot(x, y, r) {
    return '<circle cx="' + r2(x) + '" cy="' + r2(y) + '" r="' + r2(r) + '" fill="' + INK + '"/>';
  }
  function wrap(w, h, body) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + r2(w) + ' ' + r2(h) + '"' +
      ' width="' + r2(w) + '" height="' + r2(h) + '"' +
      ' style="max-width:100%;height:auto" font-family="' + FONT + '" fill="' + INK + '">' +
      body + '</svg>';
  }

  function barSet(list) {
    var s = {};
    if (list) for (var i = 0; i < list.length; i++) s[list[i] | 0] = true;
    return s;
  }
  /* 按小节线切分音符下标：[[0,1,2],[3,4],...] */
  function segments(n, bars) {
    var segs = [], cur = [];
    for (var i = 0; i < n; i++) {
      cur.push(i);
      if (bars[i]) { segs.push(cur); cur = []; }
    }
    if (cur.length) segs.push(cur);
    return segs;
  }
  /* 统一横向布局：xs=音符中心，hw=半展宽（减时线/符杠用），barX=小节线 */
  function layout(notes, bars, x0, slotFn, extraFn) {
    var xs = [], hw = [], barX = [], cur = x0;
    for (var i = 0; i < notes.length; i++) {
      var ex = extraFn ? extraFn(i) : 0;
      var w = slotFn(notes[i]) + ex;
      xs.push(cur + w / 2 + ex / 2);
      hw.push(Math.max(6, Math.min(w / 2 - 5, 11)));
      cur += w;
      if (bars[i]) { barX.push(cur + 5); cur += 14; }
    }
    return { xs: xs, hw: hw, barX: barX, endX: cur };
  }

  /* ---------------- 记号：谱例上方 / 下方 ---------------- */
  /* ctx: { xs, kind, above(i), head(i), pitch(i), dyn, hair, touch(y) } */
  function drawMarks(spec, ctx, out) {
    var marks = spec.marks || [];
    for (var k = 0; k < marks.length; k++) {
      var mk = marks[k];
      if (!mk) continue;
      var i = mk.i | 0;
      var x = ctx.xs[i];
      if (!isNum(x)) continue;
      var t = mk.t, y = ctx.above(i), hy = ctx.head(i), j, x2, mid;

      if (t === 'accent') {
        out.push(path('M' + r2(x - 8) + ',' + r2(y - 8) + 'L' + r2(x + 4) + ',' + r2(y) +
          'L' + r2(x - 8) + ',' + r2(y + 8), 2.2));
      } else if (t === 'tenuto') {
        out.push(line(x - 9, y, x + 9, y, 2.6));
      } else if (t === 'staccato') {
        out.push(dot(x, y, 2));
      } else if (t === 'fermata') {
        out.push(path('M' + r2(x - 9) + ',' + r2(y + 5) + 'Q' + r2(x) + ',' + r2(y - 9) + ' ' +
          r2(x + 9) + ',' + r2(y + 5), 1.8));
        out.push(dot(x, y - 11, 1.9));
      } else if (t === 'trill') {
        out.push(txt(x - 3, y + 4, 'tr', 12, { anchor: 'end', italic: true, weight: 700 }));
        out.push(path('M' + r2(x + 1) + ',' + r2(y) + 'q2.5,-3.5 5,0 q2.5,3.5 5,0', 1.5));
      } else if (t === 'mordent') {
        out.push(path('M' + r2(x - 9) + ',' + r2(y + 2) + 'q2.1,-5.5 4.2,0 q2.1,5.5 4.2,0 q2.1,-5.5 4.2,0', 1.7));
      } else if (t === 'grace') {
        if (ctx.kind === 'jianpu') {
          out.push(txt(x - 19, hy - 9, ctx.pitch(i), 11, { weight: 700 }));
          out.push(path('M' + r2(x - 15) + ',' + r2(hy - 8) + 'Q' + r2(x - 9) + ',' + r2(hy - 21) +
            ' ' + r2(x - 5) + ',' + r2(hy - 14), 1.2));
        } else {
          var gx = x - 17;
          out.push('<ellipse cx="' + r2(gx) + '" cy="' + r2(hy) + '" rx="3.4" ry="2.5" fill="' + INK +
            '" transform="rotate(-20 ' + r2(gx) + ' ' + r2(hy) + ')"/>');
          out.push(line(gx + 3.2, hy, gx + 3.2, hy - 16, 1));
          out.push(path('M' + r2(gx + 4) + ',' + r2(hy - 9) + 'Q' + r2(x - 9) + ',' + r2(hy - 19) +
            ' ' + r2(x - 4) + ',' + r2(hy - 6), 1.2));
        }
      } else if (t === 'breath') {
        out.push(path('M' + r2(x - 6) + ',' + r2(y - 7) + 'L' + r2(x) + ',' + r2(y + 4) +
          'L' + r2(x + 6) + ',' + r2(y - 7), 2));
      } else if (t === 'pp' || t === 'p' || t === 'mp' || t === 'mf' || t === 'f' || t === 'ff' || t === 'sf') {
        out.push(txt(x, ctx.dyn, t, 13, { italic: true, weight: 700 }));
        ctx.touch(ctx.dyn + 5);
      } else if (t === 'cresc' || t === 'dim') {
        j = isNum(mk.to) ? mk.to : i + 1;
        x2 = isNum(ctx.xs[j]) ? ctx.xs[j] : x + 40;
        if (x2 <= x) x2 = x + 40;
        mid = (x + x2) / 2;
        var h = ctx.hair;
        if (t === 'cresc') {
          out.push(path('M' + r2(x) + ',' + r2(h - 3) + 'L' + r2(x2) + ',' + r2(h - 9), 1.6, { cap: false }));
          out.push(path('M' + r2(x) + ',' + r2(h + 3) + 'L' + r2(x2) + ',' + r2(h + 9), 1.6, { cap: false }));
        } else {
          out.push(path('M' + r2(x) + ',' + r2(h - 9) + 'L' + r2(x2) + ',' + r2(h - 3), 1.6, { cap: false }));
          out.push(path('M' + r2(x) + ',' + r2(h + 9) + 'L' + r2(x2) + ',' + r2(h + 3), 1.6, { cap: false }));
        }
        out.push(txt(mid, h + 20, (t === 'cresc' ? 'cresc.' : 'dim.'), 11, { italic: true, weight: 700 }));
        ctx.touch(h + 24);
      } else if (t === 'tie') {
        j = i + 1;
        x2 = ctx.xs[j];
        if (!isNum(x2)) continue;
        var ty = ctx.tie(i, j);
        out.push(path('M' + r2(x) + ',' + r2(ty) + 'Q' + r2((x + x2) / 2) + ',' + r2(ty + 9) + ' ' + r2(x2) + ',' + r2(ty), 1.6));
        ctx.touch(ty + 11);
      } else if (t === 'slur') {
        j = isNum(mk.to) ? mk.to : i + 1;
        x2 = ctx.xs[j];
        if (!isNum(x2)) continue;
        var sy = Math.min(ctx.above(i), ctx.above(j)) - 8;
        if (sy < 8) sy = 8;
        out.push(path('M' + r2(x) + ',' + r2(sy) + 'Q' + r2((x + x2) / 2) + ',' + r2(sy - 9) + ' ' + r2(x2) + ',' + r2(sy), 1.6));
      }
    }
  }

  /* ---------------- 简谱 ---------------- */
  function jianpu(spec) {
    spec = spec || {};
    var notes = spec.notes || [];
    var bars = barSet(spec.bars);
    var marks = spec.marks || [];
    var grace = {};
    for (var m = 0; m < marks.length; m++) {
      if (marks[m] && marks[m].t === 'grace') grace[marks[m].i | 0] = true;
    }

    var BASE = 66, DIGIT = 21;      /* 数字基线 / 字号 */
    var HIY = 42, LOY = 74;         /* 高音点 / 低音点 */
    var UL1 = 88, UL2 = 94;         /* 减时线 */
    var TOPB = 46, BOTB = 98;       /* 小节线上下端 */
    var dyn = 110, hair = 106;      /* 力度记号 / 渐强渐弱 */

    var out = [];
    var maxY = 0;
    function touch(y) { if (y > maxY) maxY = y; }
    /* 有渐强／渐弱时，力度文字与其说明文字排在同一行 */
    for (var g = 0; g < marks.length; g++) {
      if (marks[g] && (marks[g].t === 'cresc' || marks[g].t === 'dim')) { dyn = hair + 20; break; }
    }
    function slot(n) {
      var d = dur(n);
      var w = d > 1 ? 26 + 20 * d : 22 + 12 * d;
      if (n && n.dot) w += 10;
      return w;
    }
    var lay = layout(notes, bars, 0, slot, function (i) { return grace[i] ? 18 : 0; });
    var xs = lay.xs, hw = lay.hw;

    /* 左侧：调号 1=C + 拍号（分数竖排） */
    var x0 = 14;
    if (spec.key) {
      out.push(txt(x0, BASE, spec.key, 14, { anchor: 'start', weight: 700 }));
      x0 += 32;
    }
    if (spec.meter && !spec.hideMeter) {
      var mcx = x0 + 14;
      var mm = String(spec.meter).split('/');
      out.push(txt(mcx, BASE - 9, mm[0], 16, { weight: 700 }));
      if (mm[1]) out.push(txt(mcx, BASE + 5, mm[1], 16, { weight: 700 }));
      x0 = mcx + 24;
    } else {
      x0 += 6;
    }
    /* 左占位不够时整体右移 */
    var need = x0 + 12;
    if (lay.xs.length && lay.xs[0] < need) {
      var dx = need - lay.xs[0];
      for (var a = 0; a < xs.length; a++) xs[a] += dx;
      for (var b = 0; b < lay.barX.length; b++) lay.barX[b] += dx;
      lay.endX += dx;
    }

    /* 数字、高低音点、附点、增时线 */
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i] || {};
      var x = xs[i], d = dur(n);
      var p = n.rest ? '0' : String(n.p == null ? '1' : n.p);
      out.push(txt(x, BASE, p, DIGIT, { weight: 700 }));
      var oc = num(n.oct, 0), k;
      if (oc > 0) for (k = 0; k < oc && k < 2; k++) out.push(dot(x, HIY - k * 8, 2.2));
      if (oc < 0) for (k = 0; k < -oc && k < 2; k++) out.push(dot(x, LOY + k * 8, 2.2));
      if (n.dot) out.push(dot(x + 12, BASE - 8, 2));
      var dn = Math.round(d) - 1;                 /* 增时线（－）条数 */
      if (dn > 0 && !n.rest) {
        for (k = 0; k < dn && k < 3; k++) out.push(line(x + 20 + k * 15 - 5, BASE - 8, x + 20 + k * 15 + 5, BASE - 8, 1.8));
      }
    }
    /* 减时线：八分一条、十六分两条（同组相连） */
    var s = 0;
    while (s < notes.length) {
      if (dur(notes[s]) <= 0.5) {
        var e = s;
        while (e + 1 < notes.length && dur(notes[e + 1]) <= 0.5 && !bars[e]) e++;
        var xa = xs[s] - hw[s], xb = xs[e] + hw[e];
        out.push(line(xa, UL1, xb, UL1, 1.6));
        var t2 = s;
        while (t2 <= e) {
          if (dur(notes[t2]) <= 0.25) {
            var u = t2;
            while (u + 1 <= e && dur(notes[u + 1]) <= 0.25) u++;
            out.push(line(xs[t2] - hw[t2], UL2, xs[u] + hw[u], UL2, 1.6));
            t2 = u + 1;
          } else t2++;
        }
        touch(UL2 + 2);
        s = e + 1;
      } else s++;
    }
    /* 小节线 */
    for (var q = 0; q < lay.barX.length; q++) out.push(line(lay.barX[q], TOPB, lay.barX[q], BOTB, 1.4));
    /* 记号 */
    drawMarks(spec, {
      xs: xs, kind: 'jianpu', dyn: dyn, hair: hair, touch: touch,
      above: function (i) {
        var y = 28 - 10 * Math.max(0, num(notes[i] && notes[i].oct, 0));
        return y < 8 ? 8 : y;
      },
      head: function () { return BASE; },
      pitch: function (i) { return String((notes[i] && notes[i].p) || '5'); },
      tie: function (i, j) { return 102; }
    }, out);
    /* 终止线 */
    var ex = lay.endX + 8;
    out.push(line(ex, TOPB, ex, BOTB, 1.4));
    out.push(line(ex + 5, TOPB, ex + 5, BOTB, 3.4));
    touch(BOTB);

    var W = Math.max(num(spec.width, 640), ex + 20);
    var H = Math.max(118, maxY + 12);
    return wrap(W, H, out.join(''));
  }

  /* ---------------- 五线谱 ---------------- */
  function staffStep(n) {
    var p = String((n && n.p) == null ? 'G4' : n.p);
    var mm = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(p);
    var st, oc;
    if (mm) {
      st = STEP[mm[1].toUpperCase()];
      oc = parseInt(mm[3], 10);
    } else {
      var dg = parseInt(p, 10);                   /* 兼容数字音名 1..7 */
      if (!isNum(dg) || dg < 1 || dg > 7) return 4;
      st = dg - 1;
      oc = 4;
    }
    if (!isNum(st)) return 4;
    return 7 * oc + st - 30 + 7 * num(n && n.oct, 0);   /* 高音谱号：E4=0 线 */
  }
  function sharp(x, y) {
    return path('M' + r2(x - 3) + ',' + r2(y - 9) + 'L' + r2(x - 4.4) + ',' + r2(y + 9), 1.2) +
      path('M' + r2(x + 3) + ',' + r2(y - 9.5) + 'L' + r2(x + 1.6) + ',' + r2(y + 8.5), 1.2) +
      path('M' + r2(x - 7) + ',' + r2(y - 2.5) + 'L' + r2(x + 6) + ',' + r2(y - 4.5), 1.3, { cap: false }) +
      path('M' + r2(x - 7) + ',' + r2(y + 2.5) + 'L' + r2(x + 6) + ',' + r2(y + 0.5), 1.3, { cap: false });
  }
  function flat(x, y) {
    return path('M' + r2(x - 3) + ',' + r2(y - 9) + 'L' + r2(x - 3) + ',' + r2(y + 1), 1.2) +
      path('M' + r2(x - 3) + ',' + r2(y + 1) + 'C' + r2(x - 1) + ',' + r2(y + 6) + ' ' +
        r2(x + 5) + ',' + r2(y + 6) + ' ' + r2(x + 5) + ',' + r2(y + 1) + 'C' + r2(x + 5) + ',' + r2(y - 4) + ' ' +
        r2(x - 1) + ',' + r2(y - 5) + ' ' + r2(x - 2) + ',' + r2(y - 1), 1.3);
  }
  /* 简化高音谱号：螺旋 + 下行竖干 + 尾部小钩 */
  function trebleClef(cx) {
    return '<path d="M' + r2(cx + 18) + ',42 C' + r2(cx + 8) + ',42 ' + r2(cx + 2) + ',50 ' + r2(cx + 2) + ',60' +
      ' C' + r2(cx + 2) + ',70 ' + r2(cx + 11) + ',76 ' + r2(cx + 17) + ',72' +
      ' C' + r2(cx + 22) + ',69 ' + r2(cx + 21) + ',62 ' + r2(cx + 16) + ',61' +
      ' C' + r2(cx + 12) + ',60 ' + r2(cx + 9) + ',63 ' + r2(cx + 9) + ',67' +
      ' C' + r2(cx + 9) + ',71 ' + r2(cx + 13) + ',74 ' + r2(cx + 16) + ',73" fill="none" stroke="' + INK +
      '" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M' + r2(cx + 18) + ',42 C' + r2(cx + 21) + ',42 ' + r2(cx + 21) + ',47 ' + r2(cx + 20) + ',54' +
      ' C' + r2(cx + 19) + ',66 ' + r2(cx + 17) + ',78 ' + r2(cx + 15) + ',86' +
      ' C' + r2(cx + 13) + ',93 ' + r2(cx + 8) + ',96 ' + r2(cx + 4) + ',94' +
      ' C' + r2(cx) + ',92 ' + r2(cx) + ',86 ' + r2(cx + 4) + ',84" fill="none" stroke="' + INK +
      '" stroke-width="1.9" stroke-linecap="round"/>';
  }
  function restGlyph(x, d) {
    if (d >= 4) return '<rect x="' + r2(x - 6) + '" y="48" width="12" height="5" fill="' + INK + '"/>';
    if (d >= 2) return '<rect x="' + r2(x - 6) + '" y="53" width="12" height="5" fill="' + INK + '"/>';
    var g = path('M' + r2(x - 2) + ',46 c 5,3 -2,5 1,8 c 3,3 -2,5 0,8 c 2,2 -3,4 -1,6', 1.6);
    if (d <= 0.5) g += dot(x + 3.5, 52, 1.8);
    return g;
  }

  function staff(spec) {
    spec = spec || {};
    var notes = spec.notes || [];
    var bars = barSet(spec.bars);
    var marks = spec.marks || [];
    var grace = {};
    for (var m = 0; m < marks.length; m++) {
      if (marks[m] && marks[m].t === 'grace') grace[marks[m].i | 0] = true;
    }

    var TOP = 42, GAP = 8, LINES = 5, BOT = TOP + GAP * (LINES - 1);   /* 42..74 */
    var dyn = 102, hair = 96;

    var out = [], i, k;
    var maxY = 0;
    function touch(y) { if (y > maxY) maxY = y; }
    for (var g = 0; g < marks.length; g++) {
      if (marks[g] && (marks[g].t === 'cresc' || marks[g].t === 'dim')) { dyn = hair + 20; break; }
    }
    function slot(n) {
      var d = dur(n);
      var w = 20 + 12 * Math.min(d, 4);
      if (w < 24) w = 24;
      if (n && n.dot) w += 8;
      if (n && n.acc) w += 10;
      return w;
    }
    var lay = layout(notes, bars, 0, slot, function (i) { return grace[i] ? 18 : 0; });
    var xs = lay.xs;

    /* 音高位置 */
    var pos = [];
    for (i = 0; i < notes.length; i++) {
      var st = staffStep(notes[i]);
      pos.push({ step: st, y: BOT - st * (GAP / 2), up: st <= 4 });
    }

    /* 左侧：谱号 + 拍号 */
    var x0 = 10;
    out.push(trebleClef(x0));
    x0 += 44;
    if (spec.meter && !spec.hideMeter) {
      var mcx = x0 + 12;
      var mm = String(spec.meter).split('/');
      out.push(txt(mcx, TOP + 14, mm[0], 16, { weight: 700 }));
      if (mm[1]) out.push(txt(mcx, TOP + 28, mm[1], 16, { weight: 700 }));
      x0 = mcx + 22;
    } else {
      x0 += 4;
    }
    var need = x0 + 12;
    if (lay.xs.length && lay.xs[0] < need) {
      var dx = need - lay.xs[0];
      for (var a = 0; a < xs.length; a++) xs[a] += dx;
      for (var b = 0; b < lay.barX.length; b++) lay.barX[b] += dx;
      lay.endX += dx;
    }
    var endX = lay.endX + 18;
    var W = Math.max(num(spec.width, 640), endX + 14);

    /* 五线 */
    for (i = 0; i < LINES; i++) out.push(line(8, TOP + i * GAP, W - 8, TOP + i * GAP, 1));

    /* 符头 / 符干 / 附点 / 临时记号 / 加线 */
    for (i = 0; i < notes.length; i++) {
      var n = notes[i] || {}, x = xs[i], d = dur(n), po = pos[i];
      if (n.rest) { out.push(restGlyph(x, d)); continue; }
      if (n.acc === '#') out.push(sharp(x - 13, po.y));
      else if (n.acc === 'b') out.push(flat(x - 13, po.y));
      var s2 = po.step, t;
      if (s2 <= -2) for (t = -2; t >= s2; t -= 2) out.push(line(x - 7.5, BOT - t * (GAP / 2), x + 7.5, BOT - t * (GAP / 2), 1));
      if (s2 >= 10) for (t = 10; t <= s2; t += 2) out.push(line(x - 7.5, BOT - t * (GAP / 2), x + 7.5, BOT - t * (GAP / 2), 1));
      if (d >= 2) {
        out.push('<ellipse cx="' + r2(x) + '" cy="' + r2(po.y) + '" rx="5.2" ry="3.7" fill="none" stroke="' +
          INK + '" stroke-width="1.5" transform="rotate(-20 ' + r2(x) + ' ' + r2(po.y) + ')"/>');
        if (d < 4) {
          var sx = po.up ? x + 4.9 : x - 4.9;
          out.push(line(sx, po.y, sx, po.up ? po.y - 27 : po.y + 27, 1.4, 1.4));
        }
      } else {
        out.push('<ellipse cx="' + r2(x) + '" cy="' + r2(po.y) + '" rx="5.2" ry="3.7" fill="' + INK +
          '" transform="rotate(-20 ' + r2(x) + ' ' + r2(po.y) + ')"/>');
        if (d > 0.5) {                       /* 四分音符：符干（八分及更短由符杠／符尾统一画） */
          var qx = po.up ? x + 4.9 : x - 4.9;
          out.push(line(qx, po.y, qx, po.up ? po.y - 27 : po.y + 27, 1.4));
        }
      }
      if (n.dot) out.push(dot(x + 9.5, po.y - 1, 2));
    }

    /* 符杠 / 符尾 */
    var s = 0;
    while (s < notes.length) {
      var nn = notes[s];
      if (!nn.rest && dur(nn) <= 0.5) {
        var e = s;
        while (e + 1 < notes.length && !notes[e + 1].rest && dur(notes[e + 1]) <= 0.5 && !bars[e]) e++;
        var up = pos[s].up;
        var by = 0;
        for (k = s; k <= e; k++) {
          var yy = up ? pos[k].y - 27 : pos[k].y + 27;
          by = (k === s) ? yy : (up ? Math.min(by, yy) : Math.max(by, yy));
        }
        if (e > s) {
          for (k = s; k <= e; k++) {
            var sx2 = up ? xs[k] + 4.9 : xs[k] - 4.9;
            out.push(line(sx2, pos[k].y, sx2, by, 1.4));
          }
          out.push(path('M' + r2(xs[s]) + ',' + r2(by) + 'L' + r2(xs[e]) + ',' + r2(by), 3.6, { cap: false }));
          var all16 = true;
          for (k = s; k <= e; k++) if (dur(notes[k]) > 0.25) all16 = false;
          if (all16) {
            out.push(path('M' + r2(xs[s]) + ',' + r2(by + (up ? 5 : -5)) + 'L' + r2(xs[e]) + ',' + r2(by + (up ? 5 : -5)), 3.2, { cap: false }));
          } else {
            var u = s;
            while (u <= e) {
              if (dur(notes[u]) <= 0.25) {
                var v = u;
                while (v + 1 <= e && dur(notes[v + 1]) <= 0.25) v++;
                out.push(path('M' + r2(xs[u]) + ',' + r2(by + (up ? 5 : -5)) + 'L' + r2(xs[v]) + ',' + r2(by + (up ? 5 : -5)), 3.2, { cap: false }));
                u = v + 1;
              } else u++;
            }
          }
        } else {
          var sxf = up ? xs[s] + 4.9 : xs[s] - 4.9;
          var ey = up ? pos[s].y - 27 : pos[s].y + 27;
          out.push(line(sxf, pos[s].y, sxf, ey, 1.4));
          var flag = up
            ? 'M' + r2(sxf) + ',' + r2(ey) + 'c 7,5 11,12 8,20'
            : 'M' + r2(sxf) + ',' + r2(ey) + 'c -7,-5 -11,-12 -8,-20';
          out.push(path(flag, 1.8));
          if (dur(nn) <= 0.25) {
            var ey2 = ey + (up ? 6 : -6);
            var flag2 = up
              ? 'M' + r2(sxf) + ',' + r2(ey2) + 'c 7,5 11,12 8,20'
              : 'M' + r2(sxf) + ',' + r2(ey2) + 'c -7,-5 -11,-12 -8,-20';
            out.push(path(flag2, 1.8));
          }
        }
        s = e + 1;
      } else s++;
    }

    /* 小节线 / 终止线 */
    for (var q = 0; q < lay.barX.length; q++) out.push(line(lay.barX[q], TOP, lay.barX[q], BOT, 1.2));
    var ex = lay.endX + 8;
    out.push(line(ex, TOP, ex, BOT, 1.2));
    out.push(line(ex + 5, TOP, ex + 5, BOT, 3.4));

    /* 记号 */
    drawMarks(spec, {
      xs: xs, kind: 'staff', dyn: dyn, hair: hair, touch: touch,
      above: function (i) {
        var y = Math.min(pos[i].y - 26, 30);
        return y < 10 ? 10 : y;
      },
      head: function (i) { return pos[i].y; },
      pitch: function (i) { return String((notes[i] && notes[i].p) || 'G4'); },
      tie: function (i, j) { return Math.max(pos[i].y, pos[j].y) + 14; }
    }, out);
    touch(BOT + 4);

    var H = Math.max(112, maxY + 12);
    return wrap(W, H, out.join(''));
  }

  return { jianpu: jianpu, staff: staff };
})();
if (typeof window !== 'undefined') { window.Notation = Notation; }
