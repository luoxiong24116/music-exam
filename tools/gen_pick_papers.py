# -*- coding: utf-8 -*-
import json, os, io, base64
from PIL import Image

ROOT = '/Users/mac/WorkBuddy/音乐中考模拟试题'
OUTS = [
    '/Users/mac/WorkBuddy/.deploy-exclude-tmp-20261217/按册选题组卷.html',
    '/Users/mac/Desktop/按册选题组卷.html',
]
DATA_SRC = '/tmp/book_data.json'
if not os.path.exists(DATA_SRC):
    DATA_SRC = os.path.join(ROOT, 'backup', 'book_data_5books_tool.json')
raw = json.load(open(DATA_SRC, encoding='utf-8'))

# ---- 收集图片 ----
refs = set()
def walkq(q):
    if isinstance(q.get('img'), str): refs.add(q['img'])
    for x in (q.get('imgs') or []):
        if isinstance(x, str): refs.add(x)
for b in raw['books']:
    for q in b['qbank']:
        walkq(q)
    for g in b['groups']:
        for q in g['qs']:
            walkq(q)

IMG = {}
total = 0
for p in sorted(refs):
    fp = os.path.join(ROOT, p)
    if not os.path.exists(fp):
        print('MISSING', p); continue
    im = Image.open(fp)
    if im.mode in ('RGBA', 'LA', 'P'):
        bg = Image.new('RGB', im.size, (255, 255, 255))
        im2 = im.convert('RGBA')
        bg.paste(im2, mask=im2.split()[-1])
        im = bg
    else:
        im = im.convert('RGB')
    im.thumbnail((560, 560))
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=82, optimize=True)
    b = buf.getvalue(); total += len(b)
    IMG[p] = 'data:image/jpeg;base64,' + base64.b64encode(b).decode('ascii')
print('images', len(IMG), '/', len(refs), 'compressed bytes', total)

data_json = json.dumps(raw['books'] if isinstance(raw, dict) else raw, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
img_json = json.dumps(IMG, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

tpl = r'''<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>音乐中考 · 按册选题组卷</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f3f5f8;color:#1f2937;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;font-size:14px;line-height:1.55;padding-bottom:84px}
.wrap{max-width:1180px;margin:0 auto;padding:16px 18px 20px}
header.top{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:15px 20px;margin-bottom:10px}
header.top h1{margin:0 0 4px;font-size:21px}
header.top .sub{color:#4b5563;font-size:13px}
header.top .hint{color:#b45309;font-size:12.5px;margin-top:4px}
.tabs{display:flex;gap:6px;flex-wrap:wrap;position:sticky;top:0;z-index:20;background:#f3f5f8;padding:8px 0 6px;border-bottom:1px solid #e5e7eb;margin-bottom:8px}
.tab{border:1px solid #d1d5db;background:#fff;border-radius:999px;padding:7px 12px;cursor:pointer;font-size:13.5px;color:#374151;display:inline-flex;align-items:center;gap:4px}
.tab .cnt{color:#6b7280;font-size:12px}
.tab .picknum{display:inline-block;min-width:18px;padding:0 5px;border-radius:9px;background:#e5e7eb;color:#374151;font-size:11.5px;text-align:center;font-weight:700}
.tab .picknum.has{background:#16a34a;color:#fff}
.tab.active{background:#2563eb;border-color:#2563eb;color:#fff}
.tab.active .cnt{color:#dbeafe}
.tab.active .picknum{background:#ffffff33;color:#fff}
.tab.active .picknum.has{background:#22c55e;color:#fff}
.toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:9px 12px;margin-bottom:8px}
.toolbar input[type=search]{flex:1;min-width:220px;border:1px solid #d1d5db;border-radius:8px;padding:8px 10px;font-size:14px;outline:none}
.toolbar input[type=search]:focus{border-color:#2563eb;box-shadow:0 0 0 2px #2563eb22}
.filters{display:flex;gap:5px;flex-wrap:wrap}
.frow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.flabel{font-size:12.5px;color:#6b7280;font-weight:700;white-space:nowrap;min-width:74px}
.chipf.lvf.on{background:#fff7ed;border-color:#fdba74;color:#9a3412}
.chipf.lvf.on span{color:#c2410c}
.chipf{border:1px solid #d1d5db;background:#fff;border-radius:7px;padding:4px 8px;font-size:12.5px;cursor:pointer;color:#4b5563;white-space:nowrap}
.chipf span{color:#9ca3af;margin-left:3px;font-size:11.5px}
.chipf.on{background:#eef2ff;border-color:#818cf8;color:#3730a3;font-weight:700}
.chipf.on span{color:#6366f1}
.selwrap{display:flex;align-items:center;gap:8px;flex:1;min-width:250px}
.selcount{font-size:13px;color:#374151;white-space:nowrap}
.selcount b{font-size:16px;color:#2563eb}
.selcount.ok b{color:#15803d}
.selcount.over b{color:#b45309}
.selcount .plan{color:#6b7280;font-size:12px}
.selcount .subct{color:#6b7280;font-size:12px}
.selbar{height:7px;background:#e5e7eb;border-radius:4px;overflow:hidden;flex:1;min-width:90px}
.selbar i{display:block;height:100%;width:0;background:#16a34a;transition:width .15s}
.info{font-size:12.5px;color:#6b7280;margin:0 2px 10px}
.btn{border:1px solid #d1d5db;background:#fff;border-radius:8px;padding:6px 10px;font-size:13px;cursor:pointer;color:#374151;white-space:nowrap}
.btn:hover{border-color:#93c5fd}
.btn.pri{background:#2563eb;border-color:#2563eb;color:#fff}
.btn.grn{background:#16a34a;border-color:#16a34a;color:#fff}
.btn.danger{color:#b91c1c;border-color:#fecaca}
.btn.sm{padding:4px 8px;font-size:12.5px}

.sechead{display:flex;align-items:center;gap:8px;margin:14px 2px 8px;padding-left:2px}
.sechead .sect{font-size:15px;font-weight:800;color:#1e3a8a}
.sechead .secc{font-size:12.5px;color:#6b7280}

.group{background:#fff;border:1px solid #cbd5e1;border-radius:12px;margin:0 0 12px;overflow:hidden}
.group-head{padding:9px 12px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.group-head .gid{font-weight:700;color:#0f766e;background:#ccfbf1;border-radius:5px;padding:1px 7px;font-size:12.5px}
.group-head .song{font-weight:700;font-size:14.5px}
.group-head .audio{font-size:12px;color:#6b7280;word-break:break-all}
.group-head .gact{margin-left:auto}
.group-head .gact.on{background:#16a34a;border-color:#16a34a;color:#fff}
.au-btn{border:1px solid #93c5fd;background:#eff6ff;color:#1d4ed8;border-radius:7px;padding:4px 9px;font-size:12.5px;cursor:pointer;white-space:nowrap;font-weight:600}
.au-btn:hover{background:#dbeafe}
.au-btn.playing{background:#2563eb;border-color:#2563eb;color:#fff}
.group-body{padding:9px 10px 2px}

.card{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;margin:0 0 9px}
.card.pickable{display:flex;gap:9px;align-items:flex-start;cursor:pointer;transition:border-color .1s,background .1s}
.card.pickable:hover{border-color:#93c5fd}
.card.pickable.picked{border-color:#16a34a;background:#f0fdf4;box-shadow:0 0 0 1px #86efac inset}
.pickcol{flex:0 0 auto;display:flex;align-items:center;padding:1px 1px 0 0;cursor:pointer}
.pickcol input{width:22px;height:22px;margin:0;accent-color:#16a34a;cursor:pointer}
.cardmain{flex:1;min-width:0}
.card .qmeta{display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:5px}
.qid{font-weight:700;color:#1d4ed8;background:#eff6ff;border-radius:5px;padding:1px 7px;font-size:12.5px}
.tag{font-size:11.5px;border-radius:4px;padding:1px 6px;background:#f3f4f6;color:#4b5563;white-space:nowrap}
.tag.kp{background:#f5f3ff;color:#6d28d9}
.tag.lv{background:#fff7ed;color:#c2410c}
.tag.focus{background:#fef3c7;color:#b45309}
.qtext{font-size:15px;font-weight:600;line-height:1.6;margin:2px 0 7px}
.qtext .subno{color:#2563eb;margin-right:5px;font-size:13px}
.qimgbox{margin:5px 0 7px;text-align:center}
.qimgbox img{max-width:min(100%,420px);max-height:280px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;cursor:zoom-in}
.opts{display:grid;gap:5px;margin:5px 0}
.opt{display:flex;align-items:flex-start;gap:8px;border:1px solid #e5e7eb;border-radius:8px;padding:5px 9px;background:#fff;font-size:14px}
.opt .key{font-weight:700;color:#6b7280;min-width:16px}
.opt.right{border-color:#86efac;background:#f0fdf4}
.opt.right .key{color:#15803d}
.ans-tag{margin-left:auto;color:#15803d;font-size:12px;font-weight:700;white-space:nowrap;padding-left:8px}
.blank-label{font-size:12px;color:#6b7280;font-weight:700;margin:4px 0 2px}
.imgopts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.imgopt{flex-direction:column;align-items:stretch;position:relative;padding:6px}
.imgopt .opt-top{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#4b5563;margin-bottom:4px}
.imgopt img{width:100%;height:140px;object-fit:contain;background:#f8fafc;border-radius:6px;cursor:zoom-in}
.answer{margin-top:7px;background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;border-radius:8px;padding:5px 9px;font-size:13.5px}
.ex{margin-top:5px;color:#4b5563;font-size:13px;background:#f9fafb;border-radius:8px;padding:5px 9px;white-space:pre-wrap}
.hint{color:#6b7280;font-size:12.5px}
.empty{background:#fff;border:1px dashed #cbd5e1;border-radius:12px;padding:28px;text-align:center;color:#6b7280}

.pickbar{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:1px solid #d1d5db;box-shadow:0 -4px 16px #00000014;z-index:40;padding:9px 14px}
.pickbar-in{max-width:1180px;margin:0 auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.pickbar .barinfo{font-size:13.5px;color:#374151;flex:1;min-width:160px}
.pickbar .barinfo b{color:#1d4ed8}

.export-panel{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:2px solid #2563eb;box-shadow:0 -6px 26px #00000038;z-index:60;padding:10px 14px 12px;max-height:82vh;overflow:auto}
.export-panel .inner{max-width:1180px;margin:0 auto;display:flex;gap:10px;align-items:stretch}
.excol{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}
.exbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px}
.exbar b{font-size:15px}
.exmode{display:inline-flex;align-items:center;gap:4px;color:#374151;cursor:pointer}
.exsum{font-size:12.5px;color:#374151;display:flex;flex-direction:column;gap:2px}
.exrow b{color:#1e3a8a}
.exrow.note{color:#6b7280}
.badgex{display:inline-block;background:#eff6ff;color:#1d4ed8;border-radius:4px;padding:0 5px;font-size:12px}
.warnx{color:#b45309;font-weight:600}
.export-panel textarea{width:100%;height:200px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.45;border:1px solid #d1d5db;border-radius:8px;padding:7px 9px;resize:vertical;white-space:pre;background:#fbfdff}
.exside{display:flex;flex-direction:column;gap:7px;justify-content:flex-start}

#lightbox{position:fixed;inset:0;background:#000c;z-index:99;display:none;align-items:center;justify-content:center;padding:24px;cursor:zoom-out}
#lightbox img{max-width:96vw;max-height:92vh;border-radius:8px;background:#fff;box-shadow:0 8px 30px #0006}
@media (max-width:760px){
  .imgopts{grid-template-columns:1fr}
  .wrap{padding:10px 10px 14px}
  .export-panel .inner{flex-direction:column}
  .exside{flex-direction:row;flex-wrap:wrap}
  .qtext{font-size:14.5px}
}
@media print{.tabs,.toolbar,.pickbar,.export-panel{display:none!important}}
</style></head>
<body>
<div class="wrap">
  <header class="top">
    <h1>音乐中考 · 按册选题组卷</h1>
    <div class="sub">五册分别出卷：<b>七年级上册 · 七年级下册 · 八年级上册 · 八年级下册 · 九年级上册</b>。每册只列出该册题库的题目（听辨题组 + 常识单选 + 判断 + 乐理），在题目左侧打勾即可选题，每册可按<b>类别</b>（听辨 / 单选 / 判断 / 乐理）与<b>等级·难度</b>（1 级基础 / 2 级中等 / 3 级较难）筛选，在题目左侧打勾即可选题；每册建议选 <b>25 题</b>，选好后点底部「生成模拟卷」导出试卷 JSON。</div>
    <div class="sub" id="topSub" style="margin-top:4px"></div>
    <div class="hint">本页含答案与解析，仅供老师选题使用，请不要上传到网站目录；勾选进度自动保存在本机浏览器。</div>
  </header>
  <div class="tabs" id="tabs"></div>
  <div class="toolbar" style="flex-direction:column;align-items:stretch;gap:8px">
    <input type="search" id="q" placeholder="搜索题号 / 题干 / 选项 / 解析 / 知识点 / 歌曲名…">
    <div class="frow">
      <span class="flabel">类别</span>
      <div class="filters" id="filters"></div>
    </div>
    <div class="frow">
      <span class="flabel">等级 · 难度</span>
      <div class="filters" id="filtersLv"></div>
    </div>
  </div>
  <div class="toolbar" style="margin-top:-2px">
    <div class="selwrap">
      <span class="selcount" id="selCount">本册已选 <b>0</b> 题</span>
      <div class="selbar"><i id="selBar"></i></div>
    </div>
    <div class="filters">
      <button class="btn sm" id="btnRand">随机选 25 题</button>
      <button class="btn sm danger" id="btnClearBook">清空本册</button>
    </div>
  </div>
  <div class="info" id="info"></div>
  <div id="content"></div>
</div>

<div class="pickbar">
  <div class="pickbar-in">
    <div class="barinfo" id="barInfo"></div>
    <button class="btn pri" id="btnMake">生成模拟卷</button>
    <button class="btn grn" id="btnMakeAll">导出全部五册</button>
  </div>
</div>

<div class="export-panel" id="exportPanel" style="display:none">
  <div class="inner">
    <div class="excol">
      <div class="exbar">
        <b id="exTitle">模拟卷导出</b>
        <label class="exmode"><input type="radio" name="sc" value="50"> 满分 50 分</label>
        <label class="exmode"><input type="radio" name="sc" value="100"> 满分 100 分</label>
        <button class="btn sm" id="btnCloseExport">关闭</button>
      </div>
      <div class="exsum" id="exSummary"></div>
      <textarea id="exportText" readonly spellcheck="false"></textarea>
    </div>
    <div class="exside">
      <button class="btn pri" id="btnCopyJson">复制试卷 JSON</button>
      <button class="btn" id="btnDownloadJson">下载 JSON</button>
      <button class="btn" id="btnCopyList">复制选题清单</button>
    </div>
  </div>
</div>

<div id="lightbox"><img id="lightboxImg" src="" alt=""></div>
<audio id="player" preload="none"></audio>

<script>
const DATA = __BOOKS__;
const IMG = __IMG__;
const L = 'ABCDEFGH';
const BK_ORDER = ['7A','7B','8A','8B','9A'];
const BOOK_MAP = {};
const IDS = {'7A':'M13','7B':'M14','8A':'M15','8B':'M16','9A':'M17'};
const T_NAME = {C:'常识单选', J:'判断', Y:'乐理'};
const LV_NAME = {1:'1 级（基础）', 2:'2 级（中等）', 3:'3 级（较难）'};
const LV_SHORT = {1:'基础', 2:'中等', 3:'较难'};
const LV_OPTS = [{k:'all',name:'全部'},{k:'1',name:'1 级 基础'},{k:'2',name:'2 级 中等'},{k:'3',name:'3 级 较难'}];
const ADVISE = 25;
const AUDIO_BASE = 'https://music-exam-24321.app.workbuddy.host/';
const SHARE = 'YMYVR7BGKZ';
const LS_KEY = 'mzzk_pick_papers_v1';

function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
function norm(s){ return String(s==null?'':s).toLowerCase(); }
function cloneQ(x){ return x==null?x:JSON.parse(JSON.stringify(x)); }
function qtextOf(q){
  return [q.id||'', q.t||'', q.q||'', (q.op||[]).join(' '), ((q.dual&&q.dual.op)||[]).join(' '), q.ex||'', q.src||'', q.kp||''].join(' ');
}

/* ---- 预处理 ---- */
DATA.forEach(function(b){
  b._gmap={}; b._uidMeta={}; b._order=[]; b._text={};
  b._counts={C:0,J:0,Y:0,G:0};
  b.groups.forEach(function(g){
    b._gmap[g.id]=g;
    var gt=[g.id, g.n||'', (g.au&&g.au.song)||'', (g.au&&g.au.file)||'', (g.kp||[]).join(' ')].join(' ').toLowerCase();
    g._text=gt;
    g.qs.forEach(function(q,j){
      var uid=g.id+'-'+(j+1);
      b._uidMeta[uid]={kind:'G', g:g, j:j, q:q};
      b._order.push(uid);
      b._text[uid]=(qtextOf(q)+' '+gt).toLowerCase();
    });
    b._counts.G += g.qs.length;
  });
  b.qbank.forEach(function(q){
    b._uidMeta[q.id]={kind:'Q', q:q};
    b._order.push(q.id);
    b._text[q.id]=qtextOf(q).toLowerCase();
    b._counts[q.t]=(b._counts[q.t]||0)+1;
  });
  b._total=b._order.length;
  BOOK_MAP[b.bk]=b;
});

/* ---- 状态 ---- */
var state = {tab:'7A', filter:'all', lv:'all', q:'', sel:{}, scoreMode:50};
try {
  var saved = JSON.parse(localStorage.getItem(LS_KEY)||'null');
  if (saved && saved.sel && typeof saved.sel==='object') state.sel=saved.sel;
  if (saved && saved.tab && BOOK_MAP[saved.tab]) state.tab=saved.tab;
  if (saved && saved.filter && ['all','G','C','J','Y'].indexOf(saved.filter)>=0) state.filter=saved.filter;
  if (saved && saved.lv && ['all','1','2','3'].indexOf(saved.lv)>=0) state.lv=saved.lv;
  if (saved && (saved.scoreMode===50 || saved.scoreMode===100)) state.scoreMode=saved.scoreMode;
} catch(e){}
BK_ORDER.forEach(function(bk){ if(!state.sel[bk] || typeof state.sel[bk]!=='object') state.sel[bk]={}; });
function saveState(){ try{ localStorage.setItem(LS_KEY, JSON.stringify({sel:state.sel, tab:state.tab, filter:state.filter, lv:state.lv, scoreMode:state.scoreMode})); }catch(e){} }
function curBook(){ return BOOK_MAP[state.tab]; }
function curSel(){ return state.sel[state.tab]; }
function countSel(bk){ return Object.keys(state.sel[bk]||{}).length; }

/* ---- 卡片渲染 ---- */
function optHtml(op, an){
  return (op||[]).map(function(t,i){
    return '<div class="opt'+(i===an?' right':'')+'"><span class="key">'+L[i]+'</span><span class="opt-text">'+esc(t)+'</span>'+(i===an?'<span class="ans-tag">正确答案</span>':'')+'</div>';
  }).join('');
}
function answerText(q){
  var s=(L[q.an]||'?')+'. '+((q.op||[])[q.an]||'');
  if(q.dual) s+='　｜　第 2 空：'+(L[q.dual.an]||'?')+'. '+((q.dual.op||[])[q.dual.an]||'');
  return s;
}
function mediaHtml(q){
  var h='';
  if(q.img) h+='<div class="qimgbox"><img class="zoomable" data-path="'+esc(q.img)+'" src="'+(IMG[q.img]||'')+'" alt="题图"></div>';
  return h;
}
function cardHtml(uid, q, opts){
  opts=opts||{};
  var picked=!!curSel()[uid];
  var h='<div class="card pickable'+(picked?' picked':'')+'" data-uid="'+esc(uid)+'">';
  h+='<label class="pickcol" title="勾选加入试卷"><input type="checkbox" class="pick" data-uid="'+esc(uid)+'"'+(picked?' checked':'')+'></label>';
  h+='<div class="cardmain">';
  var meta='<div class="qmeta"><span class="qid">'+esc(uid)+'</span>';
  if(opts.typeName) meta+='<span class="tag">'+esc(opts.typeName)+'</span>';
  if(q.kp) meta+='<span class="tag kp">'+esc(q.kp)+'</span>';
  if(q.lv) meta+='<span class="tag lv">'+esc(LV_NAME[q.lv]||('等级 '+q.lv))+'</span>';
  if(q.focus) meta+='<span class="tag focus">★ 重点</span>';
  meta+='</div>';
  h+=meta;
  var stem=(opts.subno?'<span class="subno">'+esc(opts.subno)+'</span>':'')+esc(q.q);
  h+='<div class="qtext">'+stem+'</div>';
  h+=mediaHtml(q);
  if(q.imgs && q.imgs.length){
    h+='<div class="opts imgopts">';
    (q.op||[]).forEach(function(t,i){
      var src=IMG[q.imgs[i]]||'';
      h+='<div class="opt imgopt'+(i===q.an?' right':'')+'">'+
        '<div class="opt-top"><span class="key">'+L[i]+'</span><span>'+esc(t)+'</span>'+(i===q.an?'<span class="ans-tag">正确答案</span>':'')+'</div>'+
        (src?'<img class="zoomable" data-path="'+esc(q.imgs[i])+'" src="'+src+'" alt="'+esc(t)+'">':'<div class="hint">图片缺失：'+esc(q.imgs[i]||'')+'</div>')+
        '</div>';
    });
    h+='</div>';
  } else if(q.dual){
    h+='<div class="blank-label">第 1 空</div><div class="opts">'+optHtml(q.op, q.an)+'</div>';
    h+='<div class="blank-label">第 2 空</div><div class="opts">'+optHtml(q.dual.op, q.dual.an)+'</div>';
  } else {
    h+='<div class="opts">'+optHtml(q.op, q.an)+'</div>';
  }
  h+='<div class="answer"><b>正确答案：</b>'+esc(answerText(q))+'</div>';
  if(q.ex) h+='<div class="ex"><b>解析：</b>'+esc(q.ex)+'</div>';
  if(q.src) h+='<div class="hint">来源：'+esc(q.src)+'</div>';
  h+='</div></div>';
  return h;
}
function secHead(t, c){
  return '<div class="sechead"><span class="sect">'+esc(t)+'</span><span class="secc">'+esc(c)+'</span></div>';
}

/* ---- 顶部 tabs / 筛选 / 计数 ---- */
function renderTabs(){
  document.getElementById('tabs').innerHTML=BK_ORDER.map(function(bk){
    var b=BOOK_MAP[bk], n=countSel(bk);
    return '<button class="tab'+(state.tab===bk?' active':'')+'" data-bk="'+bk+'">'+esc(b.short)+
      '<span class="picknum'+(n?' has':'')+'" id="picknum-'+bk+'">'+n+'</span>'+
      '<span class="cnt">/'+b._total+'</span></button>';
  }).join('');
}
function countBy(b, cat, lv){
  var n=0;
  if(cat==='all' || cat==='G'){
    b.groups.forEach(function(g){
      g.qs.forEach(function(q){ if(lv==='all' || String(q.lv||'')===lv) n++; });
    });
  }
  if(cat==='all' || cat==='C' || cat==='J' || cat==='Y'){
    b.qbank.forEach(function(q){
      if(cat!=='all' && q.t!==cat) return;
      if(lv!=='all' && String(q.lv||'')!==lv) return;
      n++;
    });
  }
  return n;
}
function lvOk(q){ return state.lv==='all' || String(q.lv||'')===state.lv; }
function groupMatchUids(g){
  var b=curBook(), kw=norm(state.q).trim();
  if(state.filter!=='all' && state.filter!=='G') return [];
  var out=[];
  g.qs.forEach(function(q,j){
    var uid=g.id+'-'+(j+1);
    if(!lvOk(q)) return;
    if(kw && b._text[uid].indexOf(kw)<0 && g._text.indexOf(kw)<0) return;
    out.push(uid);
  });
  return out;
}
function renderFilters(){
  var b=curBook();
  var opts=[{k:'all',name:'全部'},{k:'G',name:'听辨题'},{k:'C',name:'单选'},{k:'J',name:'判断'},{k:'Y',name:'乐理'}];
  document.getElementById('filters').innerHTML=opts.map(function(o){
    return '<button class="chipf'+(state.filter===o.k?' on':'')+'" data-f="'+o.k+'">'+o.name+'<span>'+countBy(b,o.k,state.lv)+'</span></button>';
  }).join('');
  document.getElementById('filtersLv').innerHTML=LV_OPTS.map(function(o){
    return '<button class="chipf lvf'+(state.lv===o.k?' on':'')+'" data-lv="'+o.k+'">'+o.name+'<span>'+countBy(b,state.filter,o.k)+'</span></button>';
  }).join('');
}
function updateCounts(){
  BK_ORDER.forEach(function(bk){
    var el=document.getElementById('picknum-'+bk);
    if(el){ var n=countSel(bk); el.textContent=n; el.classList.toggle('has', n>0); }
  });
  var b=curBook(), sel=curSel(), n=0, nl=0, ni=0;
  Object.keys(sel).forEach(function(uid){
    var m=b._uidMeta[uid]; if(!m) return;
    n++;
    if(m.kind==='G') nl++; else ni++;
  });
  var sc=document.getElementById('selCount');
  if(sc){
    sc.className='selcount'+(n===ADVISE?' ok':(n>ADVISE?' over':''));
    sc.innerHTML='本册已选 <b>'+n+'</b> 题 <span class="plan">/ 建议 '+ADVISE+' 题</span> <span class="subct">（听辨 '+nl+' 小题 · 独立 '+ni+' 题）</span>';
  }
  var bar=document.getElementById('selBar');
  if(bar) bar.style.width=Math.min(100, Math.round(n/ADVISE*100))+'%';
  var bi=document.getElementById('barInfo');
  if(bi) bi.innerHTML='<b>'+esc(b.short)+'</b> 已选 <b>'+n+'</b> / '+ADVISE+' 题';
  var mk=document.getElementById('btnMake');
  if(mk) mk.textContent='生成模拟卷（'+b.short+' '+n+' 题）';
  var bkCount=BK_ORDER.filter(function(k){ return countSel(k)>0; }).length;
  var ma=document.getElementById('btnMakeAll');
  if(ma) ma.textContent='导出全部五册'+(bkCount?'（已选 '+bkCount+' 册）':'');
}

/* ---- 主内容渲染 ---- */
function renderContent(){
  stopAudio();
  var b=curBook(), filter=state.filter, kw=norm(state.q).trim();
  var parts=[], matchCount=0;

  if(filter==='all' || filter==='G'){
    var gHtml=[], gShow=0, subShow=0;
    b.groups.forEach(function(g){
      var uids=groupMatchUids(g);
      if(!uids.length) return;
      var subs=uids.map(function(uid){ var mm=b._uidMeta[uid]; return {uid:uid, j:mm.j, q:mm.q}; });
      gShow++; subShow+=subs.length;
      var allSel=uids.every(function(uid){ return !!curSel()[uid]; });
      gHtml.push('<div class="group" data-gid="'+esc(g.id)+'">'+
        '<div class="group-head">'+
          '<button class="au-btn" data-gid="'+esc(g.id)+'" title="试听本段音频（需联网）">▶ 试听</button>'+
          '<span class="gid">'+esc(g.id)+'</span>'+
          '<span class="song">'+esc(g.n||(g.au&&g.au.song)||'')+'</span>'+
          (g.focus?'<span class="tag focus">★ 重点</span>':'')+
          '<span class="audio">'+esc((g.au&&g.au.label)||'音频')+' · '+esc((g.au&&g.au.file)||'')+'</span>'+
          '<button class="btn sm gact'+(allSel?' on':'')+'" data-gact="'+esc(g.id)+'">'+(allSel?'取消本段':'全选本段（'+uids.length+' 题）')+'</button>'+
        '</div>'+
        '<div class="group-body">'+
          subs.map(function(x){ return cardHtml(x.uid, x.q, {typeName:'听辨题', subno:'第 '+(x.j+1)+' 小题'}); }).join('')+
        '</div>'+
      '</div>');
    });
    if(gHtml.length){
      parts.push(secHead('听辨题组（音频题）', gShow+' 组 / '+subShow+' 小题'));
      parts.push(gHtml.join(''));
      matchCount+=subShow;
    }
  }

  var types = filter==='all' ? ['C','J','Y'] : (filter==='G' ? [] : [filter]);
  types.forEach(function(t){
    var arr=b.qbank.filter(function(q){
      if(q.t!==t) return false;
      if(!lvOk(q)) return false;
      if(kw && b._text[q.id].indexOf(kw)<0) return false;
      return true;
    });
    if(!arr.length) return;
    matchCount+=arr.length;
    parts.push(secHead(T_NAME[t]||t, arr.length+' 题'));
    parts.push(arr.map(function(q){ return cardHtml(q.id, q, {typeName:T_NAME[t]||t}); }).join(''));
  });

  document.getElementById('content').innerHTML = parts.length ? parts.join('') : '<div class="empty">没有符合条件的题目，换个关键词、类别或等级试试。</div>';
  var flt=[];
  if(filter!=='all') flt.push('类别：'+({G:'听辨题',C:'单选',J:'判断',Y:'乐理'}[filter]||filter));
  if(state.lv!=='all') flt.push('等级：'+(LV_NAME[state.lv]||state.lv));
  var info='本册共 '+b._total+' 题：听辨 '+b._counts.G+' 小题（'+b.groups.length+' 组）· 单选 '+b._counts.C+' · 判断 '+b._counts.J+' · 乐理 '+b._counts.Y;
  if(kw || flt.length){
    info += '；当前匹配 '+matchCount+' 题'+(flt.length?('（'+flt.join('；')+'）'):'')+(kw?('（搜索：'+state.q+'）'):'');
  } else {
    info += '；当前显示 '+matchCount+' 题';
  }
  document.getElementById('info').textContent=info;
}

/* ---- 勾选 ---- */
function setPick(uid, on){
  var bk=state.tab, sel=curSel();
  if(on) sel[uid]=1; else delete sel[uid];
  saveState();
  var card=document.querySelector('#content .card.pickable[data-uid="'+uid+'"]');
  if(card){
    card.classList.toggle('picked', !!on);
    var cb=card.querySelector('.pick'); if(cb) cb.checked=!!on;
  }
  var m=curBook()._uidMeta[uid];
  if(m && m.kind==='G') refreshGact(m.g.id);
  updateCounts();
}
function refreshGact(gid){
  var g=curBook()._gmap[gid]; if(!g) return;
  var uids=groupMatchUids(g);
  var all=uids.length>0 && uids.every(function(uid){ return !!curSel()[uid]; });
  var btn=document.querySelector('.gact[data-gact="'+gid+'"]');
  if(btn){ btn.classList.toggle('on', all); btn.textContent = all ? '取消本段' : ('全选本段（'+uids.length+' 题）'); }
}
function toggleGroup(gid){
  var b=curBook(), g=b._gmap[gid]; if(!g) return;
  var uids=groupMatchUids(g);
  if(!uids.length) return;
  var all=uids.every(function(uid){ return !!curSel()[uid]; });
  uids.forEach(function(uid){
    if(all) delete curSel()[uid]; else curSel()[uid]=1;
  });
  saveState();
  uids.forEach(function(uid){
    var card=document.querySelector('#content .card.pickable[data-uid="'+uid+'"]');
    if(card){
      card.classList.toggle('picked', !!curSel()[uid]);
      var cb=card.querySelector('.pick'); if(cb) cb.checked=!!curSel()[uid];
    }
  });
  refreshGact(gid); updateCounts();
}
function visibleUids(){
  var b=curBook(), kw=norm(state.q).trim(), out=[], f=state.filter;
  if(f==='all' || f==='G'){
    b.groups.forEach(function(g){
      groupMatchUids(g).forEach(function(uid){ out.push(uid); });
    });
  }
  var types = f==='all' ? ['C','J','Y'] : (f==='G' ? [] : [f]);
  types.forEach(function(t){
    b.qbank.forEach(function(q){
      if(q.t!==t) return;
      if(!lvOk(q)) return;
      if(kw && b._text[q.id].indexOf(kw)<0) return;
      out.push(q.id);
    });
  });
  return out;
}
function randPick(){
  var pool=visibleUids();
  if(!pool.length){ alert('当前没有可选的题目（请检查搜索、类别或等级筛选）。'); return; }
  var n=Math.min(ADVISE, pool.length);
  if(countSel(state.tab)>0 && !confirm('随机选题会替换【'+curBook().short+'】当前已选的 '+countSel(state.tab)+' 题，继续吗？')) return;
  if(pool.length<ADVISE && !confirm('当前筛选结果只有 '+pool.length+' 题，不足 '+ADVISE+' 题，将把这 '+pool.length+' 题全部选入，继续吗？')) return;
  for(var i=pool.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var tmp=pool[i]; pool[i]=pool[j]; pool[j]=tmp; }
  state.sel[state.tab]={};
  pool.slice(0,n).forEach(function(uid){ state.sel[state.tab][uid]=1; });
  saveState(); renderContent(); updateCounts();
}
function clearBook(){
  var n=countSel(state.tab);
  if(!n) return;
  if(!confirm('确定清空【'+curBook().name+'】已选的 '+n+' 题吗？')) return;
  state.sel[state.tab]={};
  saveState(); renderContent(); updateCounts();
}

/* ---- 音频试听 ---- */
var playingGid='';
function auUrl(file){ return AUDIO_BASE + String(file).split('/').map(encodeURIComponent).join('/') + '?sharecode=' + SHARE; }
function resetPlayBtn(){
  var btn=document.querySelector('.au-btn.playing');
  if(btn){ btn.classList.remove('playing'); btn.textContent='▶ 试听'; }
  playingGid='';
}
function stopAudio(){
  var p=document.getElementById('player');
  if(p){ try{ p.pause(); }catch(e){} }
  resetPlayBtn();
}
function toggleAudio(gid, btn){
  var g=curBook()._gmap[gid];
  if(!g || !g.au || !g.au.file) return;
  var p=document.getElementById('player');
  if(playingGid===gid && p && !p.paused){ stopAudio(); return; }
  stopAudio();
  p.src=auUrl(g.au.file);
  playingGid=gid;
  btn.classList.add('playing'); btn.textContent='⏳ 加载…';
  var pr;
  try { pr=p.play(); } catch(e){ pr=null; }
  if(pr && pr.then){
    pr.then(function(){ if(playingGid===gid) btn.textContent='⏹ 停止'; }, function(){
      if(playingGid===gid){ btn.classList.remove('playing'); btn.textContent='▶ 试听'; playingGid=''; }
      alert('音频播放失败：请确认电脑已联网（音频从线上资源读取）。');
    });
  } else {
    btn.textContent='⏹ 停止';
  }
}

/* ---- 生成试卷 ---- */
var Q_KEEP=['t','q','op','an','ex','src','kp','lv','img','imgs','dual'];
function buildPaper(bk){
  var b=BOOK_MAP[bk], sel=state.sel[bk]||{}, passages=[], nListen=0, nInd=0, nSeg=0;
  b.groups.forEach(function(g){
    var qs=[];
    g.qs.forEach(function(q,j){
      var uid=g.id+'-'+(j+1);
      if(sel[uid]) qs.push(cloneQ(q));
    });
    if(qs.length){
      passages.push({gid:g.id, au:cloneQ(g.au), bk:b.bk, song:(g.n||(g.au&&g.au.song)||''), qs:qs});
      nListen+=qs.length; nSeg++;
    }
  });
  b.qbank.forEach(function(q){
    if(!sel[q.id]) return;
    var cq={};
    Q_KEEP.forEach(function(k){ if(q[k]!==undefined) cq[k]=cloneQ(q[k]); });
    passages.push({gid:'', au:null, bk:b.bk, song:'', qs:[cq]});
    nInd++;
  });
  var qn=nListen+nInd;
  var total=state.scoreMode;
  var limit=total===100?40:25;
  var per=qn?Math.round(total/qn*100)/100:0;
  var paper={
    id:IDS[bk],
    title:b.name+' 模拟卷',
    desc:'按'+b.name+'题库选题组卷：听辨题 '+nListen+' 小题（'+nSeg+' 段音频）＋独立题 '+nInd+' 题，共 '+qn+' 小题，每小题 '+per+' 分，满分 '+total+' 分，限时 '+limit+' 分钟',
    totalScore:total,
    limitMin:limit,
    passages:passages
  };
  return {paper:paper, nListen:nListen, nInd:nInd, nSeg:nSeg, qn:qn, total:total, limit:limit, per:per};
}
var exports_={json:'', list:'', filename:''};
function pad2(n){ return n<10?('0'+n):(''+n); }
function dateStr(){
  var d=new Date();
  return ''+d.getFullYear()+pad2(d.getMonth()+1)+pad2(d.getDate());
}
function listLine(bk, r){
  var b=BOOK_MAP[bk], sel=state.sel[bk]||{};
  var lines=[];
  b.groups.forEach(function(g){
    g.qs.forEach(function(_,j){
      var uid=g.id+'-'+(j+1);
      if(sel[uid]) lines.push(bk+'\t'+uid);
    });
  });
  b.qbank.forEach(function(q){ if(sel[q.id]) lines.push(bk+'\t'+q.id); });
  return lines;
}
function buildListText(list){
  var lines=['# 音乐中考按册选题清单（'+dateStr()+'）','# 每行：册别 Tab 题目编号（听辨小题为 组号-小题序号，独立题为题号）'];
  list.forEach(function(x){
    var b=BOOK_MAP[x.bk], r=x.res;
    lines.push('# '+b.name+'（'+x.bk+'）：共 '+r.qn+' 题（听辨 '+r.nListen+' 小题 / '+r.nSeg+' 段；独立题 '+r.nInd+' 题）');
    lines=list.concat(listLine(x.bk, r));
  });
  return lines.join('\n');
}
function openExport(mode){
  var bk=state.tab;
  if(mode==='cur'){
    if(countSel(bk)===0){ alert('【'+curBook().short+'】还没有勾选题目，请先在题目前面打勾。'); return; }
    if(countSel(bk)!==ADVISE && !confirm('【'+curBook().short+'】已选 '+countSel(bk)+' 题（建议 '+ADVISE+' 题），仍要生成模拟卷吗？')) return;
  } else {
    var any=BK_ORDER.filter(function(k){ return countSel(k)>0; });
    if(!any.length){ alert('五册都还没有勾选题目，请先在题目前面打勾。'); return; }
  }
  exports_.mode=mode;
  renderExport();
  document.getElementById('exportPanel').style.display='block';
}
function renderExport(){
  var list;
  if(exports_.mode==='cur'){
    list=[{bk:state.tab, res:buildPaper(state.tab)}];
  } else {
    list=BK_ORDER.filter(function(k){ return countSel(k)>0; }).map(function(k){ return {bk:k, res:buildPaper(k)}; });
  }
  var papers=list.map(function(x){ return x.res.paper; });
  var sum='';
  list.forEach(function(x){
    var b=BOOK_MAP[x.bk], r=x.res;
    sum+='<div class="exrow"><b>'+esc(b.name)+'</b> <span class="badgex">'+r.qn+' 题</span> '+
      '听辨 '+r.nListen+' 小题（'+r.nSeg+' 段）＋独立题 '+r.nInd+' 题 · 满分 '+r.total+' · 每题 '+r.per+' 分 · 限时 '+r.limit+' 分钟'+
      (countSel(x.bk)!==ADVISE?' <span class="warnx">已选 '+countSel(x.bk)+' 题（建议 '+ADVISE+'）</span>':'')+
      '</div>';
  });
  if(exports_.mode==='all'){
    var none=BK_ORDER.filter(function(k){ return countSel(k)===0; });
    if(none.length) sum+='<div class="exrow note">未选跳过：'+none.map(function(k){ return BOOK_MAP[k].short; }).join('、')+'</div>';
  }
  sum+='<div class="exrow note">试卷 id：'+list.map(function(x){ return x.res.paper.id+'（'+BOOK_MAP[x.bk].short+'）'; }).join('、')+'；听辨题按音频段合并 passage，独立题为无音频 passage（au:null）。</div>';
  document.getElementById('exSummary').innerHTML=sum;
  var jsonText=JSON.stringify(exports_.mode==='all' ? papers : papers[0], null, 1);
  document.getElementById('exportText').value=jsonText;
  document.getElementById('exTitle').textContent = exports_.mode==='all' ? ('全部模拟卷 JSON（'+papers.length+' 套）') : ('本册模拟卷 JSON（'+BOOK_MAP[state.tab].short+'）');
  exports_.json=jsonText;
  exports_.list=buildListText(list);
  exports_.filename='按册模拟卷-'+(exports_.mode==='all' ? ('全部'+papers.length+'套') : BOOK_MAP[state.tab].short)+'-'+dateStr();
  document.querySelectorAll('#exportPanel input[name=sc]').forEach(function(r){ r.checked=(+r.value)===state.scoreMode; });
}
function copyText(txt, okMsg){
  function fallback(){
    var ta=document.createElement('textarea'); ta.value=txt; ta.style.position='fixed'; ta.style.left='-9999px'; document.body.appendChild(ta); ta.select();
    try{ document.execCommand('copy'); alert(okMsg); }catch(e){ alert('复制失败，请手动全选文本框内容复制。'); }
    document.body.removeChild(ta);
  }
  if(navigator.clipboard && window.isSecureContext){
    navigator.clipboard.writeText(txt).then(function(){ alert(okMsg); }, fallback);
  } else fallback();
}
function downloadText(name, text, mime){
  var blob=new Blob([text], {type:(mime||'application/json')+';charset=utf-8'});
  var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function(){ try{ URL.revokeObjectURL(a.href); }catch(e){} }, 2000);
}

/* ---- 事件绑定 ---- */
document.getElementById('tabs').addEventListener('click', function(e){
  var t=e.target.closest('.tab'); if(!t) return;
  var bk=t.getAttribute('data-bk'); if(bk===state.tab) return;
  state.tab=bk; state.q=''; document.getElementById('q').value='';
  saveState(); stopAudio();
  renderTabs(); renderFilters(); renderContent(); updateCounts();
  window.scrollTo({top:0, behavior:'smooth'});
});
document.getElementById('filters').addEventListener('click', function(e){
  var f=e.target.closest('.chipf[data-f]'); if(!f) return;
  state.filter=f.getAttribute('data-f'); saveState();
  renderFilters(); renderContent(); updateCounts();
});
document.getElementById('filtersLv').addEventListener('click', function(e){
  var f=e.target.closest('.chipf[data-lv]'); if(!f) return;
  state.lv=f.getAttribute('data-lv'); saveState();
  renderFilters(); renderContent(); updateCounts();
});
var searchTimer=null;
document.getElementById('q').addEventListener('input', function(e){
  clearTimeout(searchTimer);
  var v=e.target.value;
  searchTimer=setTimeout(function(){ state.q=v; renderContent(); updateCounts(); }, 180);
});
var contentEl=document.getElementById('content');
contentEl.addEventListener('change', function(e){
  var cb=e.target.closest('.pick'); if(!cb) return;
  setPick(cb.getAttribute('data-uid'), cb.checked);
});
contentEl.addEventListener('click', function(e){
  var au=e.target.closest('.au-btn');
  if(au){ toggleAudio(au.getAttribute('data-gid'), au); return; }
  var ga=e.target.closest('.gact');
  if(ga){ toggleGroup(ga.getAttribute('data-gact')); return; }
  var zm=e.target.closest('.zoomable');
  if(zm){ openLightbox(zm.getAttribute('src'), zm.getAttribute('data-path')||''); return; }
  if(e.target.closest('.pickcol') || e.target.closest('button') || e.target.closest('.zoomable')) return;
  var card=e.target.closest('.card.pickable'); if(!card) return;
  var uid=card.getAttribute('data-uid');
  setPick(uid, !curSel()[uid]);
});
function openLightbox(src, path){
  var lb=document.getElementById('lightbox'), im=document.getElementById('lightboxImg');
  im.src=src; im.title=path||''; lb.style.display='flex';
}
document.getElementById('lightbox').addEventListener('click', function(){ this.style.display='none'; });
document.getElementById('btnRand').addEventListener('click', randPick);
document.getElementById('btnClearBook').addEventListener('click', clearBook);
document.getElementById('btnMake').addEventListener('click', function(){ openExport('cur'); });
document.getElementById('btnMakeAll').addEventListener('click', function(){ openExport('all'); });
document.getElementById('btnCloseExport').addEventListener('click', function(){ document.getElementById('exportPanel').style.display='none'; });
document.getElementById('btnCopyJson').addEventListener('click', function(){ copyText(exports_.json, '已复制试卷 JSON，发给我即可写进题库。'); });
document.getElementById('btnDownloadJson').addEventListener('click', function(){ downloadText(exports_.filename+'.json', exports_.json, 'application/json'); });
document.getElementById('btnCopyList').addEventListener('click', function(){ copyText(exports_.list, '已复制选题清单。'); });
document.querySelectorAll('#exportPanel input[name=sc]').forEach(function(r){
  r.addEventListener('change', function(){
    if(!r.checked) return;
    state.scoreMode=+r.value; saveState();
    if(document.getElementById('exportPanel').style.display!=='none') renderExport();
  });
});
document.addEventListener('keydown', function(e){
  if(e.key==='Escape'){
    document.getElementById('lightbox').style.display='none';
    document.getElementById('exportPanel').style.display='none';
  }
});
var playerEl=document.getElementById('player');
if(playerEl){
  playerEl.addEventListener('ended', function(){ resetPlayBtn(); });
  playerEl.addEventListener('error', function(){});
}

/* ---- 初始化 ---- */
document.getElementById('topSub').innerHTML = BK_ORDER.map(function(bk){
  var b=BOOK_MAP[bk];
  return '<b>'+esc(b.short)+'</b> '+b._total+' 题';
}).join(' · ') + '（合计 '+BK_ORDER.reduce(function(a,k){return a+BOOK_MAP[k]._total;},0)+' 题；识谱题/通用复习题不属于单册，不列入）';
renderTabs(); renderFilters(); renderContent(); updateCounts();
</script>
</body></html>'''

html = tpl.replace('__BOOKS__', data_json).replace('__IMG__', img_json)
for out in OUTS:
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, 'w', encoding='utf-8').write(html)
    print('written', out, len(html.encode('utf-8')), 'bytes')
