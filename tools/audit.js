#!/usr/bin/env node
/* 题库全面体检：node tools/audit.js */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { GROUPS, QBANK } = new Function(fs.readFileSync(path.join(ROOT, 'src/qbank.js'), 'utf8') + ';return {GROUPS,QBANK};')();
const { SCOREQ } = new Function(fs.readFileSync(path.join(ROOT, 'src/scoreq.js'), 'utf8') + ';return {SCOREQ};')();
const norm = s => (s || '').replace(/[《》（）()·、，,。.！!？?：:；;"'“”‘’\s\-—～~]/g, '');
let errs = [], warns = [];

function checkQ(x, where) {
  /* 1 答案越界 */
  if (!(x.an >= 0 && x.an < (x.op || []).length)) errs.push(`[${where}] 答案越界 ${x.q}`);
  /* 2 选项重复/近重复 */
  const seen = {};
  (x.op || []).forEach((o, i) => {
    const k = norm(String(o));
    if (seen[k] !== undefined) errs.push(`[${where}] 选项重复 "${o}" ${x.q}`);
    seen[k] = i;
    Object.keys(seen).forEach(k2 => {
      if (k2 !== k && k2.length >= 2 && k.length >= 2 && (k.includes(k2) || k2.includes(k)))
        warns.push(`[${where}] 选项近似 "${o}" ~ "${x.op[seen[k2]]}" ${x.q}`);
    });
  });
  /* 3 禁用内容 */
  if (/音程|和弦/.test(x.q + (x.op || []).join())) errs.push(`[${where}] 含音程/和弦 ${x.q}`);
  if (/调号/.test(x.q) || x.kp === '调式调号') errs.push(`[${where}] 调号题残留 ${x.q}`);
  /* 4 题面泄露：正确答案关键词出现在题干（判断题跳过——选项只有"正确/错误"） */
  const right = String((x.op || [])[x.an] || '');
  const rk = norm(right).replace(/地区|民歌|一带|风格|记号/g, '');
  if (x.t !== 'J' && rk.length >= 3 && !/^(图|第)/.test(right) && !/^(正确|错误)$/.test(right) && norm(x.q).includes(rk) && !norm(x.q).includes('《' + rk)) {
    /* 题干《曲名》内出现不算泄露（曲名本身是题目对象） */
    const stemNoTitle = x.q.replace(/《[^》]+》/g, '');
    if (norm(stemNoTitle).includes(rk)) errs.push(`[${where}] 题面泄露答案 "${right}" ${x.q}`);
  }
  /* 5 题干《曲名》括号内泄露（绣荷包类） */
  const m = x.q.match(/《([^》]+)》/);
  if (m && /[（(]/.test(m[1])) {
    const inside = m[1].replace(/^[^（）()]*[（(]/, '').replace(/[)）]$/, '');
    (x.op || []).forEach(o => {
      const ok = norm(String(o)).replace(/地区|民歌|一带/g, '');
      if (ok.length >= 2 && norm(inside).includes(ok)) errs.push(`[${where}] 曲名括号泄露 "${m[1]}" vs "${o}"`);
    });
  }
  /* 6 解析与答案一致（答案词去后缀后应在解析中出现） */
  if (x.ex && right) {
    const core = right.replace(/[（(].*/, '').replace(/地区|民歌|一带/g, '').slice(0, 4);
    if (core.length >= 2 && !x.ex.includes(core) && !/图A|图B|图C|图D|正确|错误/.test(right))
      warns.push(`[${where}] 解析未含答案词 "${right}" ${x.q}`);
  }
  /* 7 图片存在 */
  (x.imgs || []).forEach(p => { if (!fs.existsSync(path.join(ROOT, p))) errs.push(`[${where}] 图片缺失 ${p}`); });
  /* 8 dual 校验 */
  if (x.dual && !(x.dual.an >= 0 && x.dual.an < x.dual.op.length)) errs.push(`[${where}] 第二空答案越界 ${x.q}`);
}

QBANK.forEach(x => checkQ(x, x.id));
/* 音频与曲目一致性：按 manifest 反查音频所属曲目，与题组曲目比对（防"少年 ⊂ 青少年管弦乐队指南"式串味） */
const MANI = JSON.parse(fs.readFileSync(path.join(ROOT, 'audio/manifest.json'), 'utf8'));
const AUNORM = {};
MANI.forEach(a => { AUNORM[a.out] = norm(a.song); });
const coreNorm = n => norm(String(n || '').replace(/[（(](片段|选段|节选|选曲|山西民歌|云南民歌)[)）]\s*$/, ''));
GROUPS.forEach(g => {
  if (!fs.existsSync(path.join(ROOT, g.au.file))) errs.push(`[${g.id}] 音频缺失 ${g.au.file}`);
  const want = AUNORM[g.au.file];
  const got = coreNorm(g.n);
  if (want && got && want !== got && !want.includes(got) && !got.includes(want))
    errs.push(`[${g.id}] 音频与曲目不符：《${g.n}》 -> ${g.au.file}（${want}）`);
  g.qs.forEach((x, i) => checkQ(x, g.id + '#' + i));
});
SCOREQ.forEach(x => {
  checkQ(x, x.id);
  /* 力度记号题答案与谱例对齐 */
  const DYN = { ppp: '最弱', pp: '很弱', p: '弱', mp: '中弱', mf: '中强', f: '强', ff: '很强', fff: '最强', sf: '突强', cresc: '渐强', dim: '渐弱' };
  const marks = (((x.score || {}).spec || {}).marks || []).filter(mk => DYN[mk.t]);
  if (marks.length) {
    const want = marks.map(mk => DYN[mk.t]).join('、').replace(/、|，/g, '');
    const got = String(x.op[x.an]).replace(/[（(][a-zA-Z.]+[)）]/g, '').replace(/、|，/g, '');
    if (want !== got) errs.push(`[${x.id}] 力度题答案与谱例不符：谱例${want} vs 答案${got}`);
    if (/[a-z]{1,4}/.test(String(x.op.join('')).replace(/音符|节拍/g, '')))
      warns.push(`[${x.id}] 力度题选项仍含字母 ${x.op.join('/')}`);
  }
});

/* 教材结构题残留 */
QBANK.forEach(x => { if (x.kp === '教材结构' || /出自.*哪一个单元|出自哪一册|位于.*第.+单元/.test(x.q)) errs.push(`[${x.id}] 教材结构题残留 ${x.q}`); });
GROUPS.forEach(g => g.qs.forEach((x, i) => { if (x.kp === '教材结构' || /哪一个单元|哪一册教材/.test(x.q)) errs.push(`[${g.id}#${i}] 教材结构题残留 ${x.q}`); }));

/* 试卷体检 */
const { PAPERS2 } = new Function(fs.readFileSync(path.join(ROOT, 'src/papers2.js'), 'utf8') + ';return {PAPERS2};')();
const gById = {}; GROUPS.forEach(g => gById[g.id] = g);
PAPERS2.forEach(p => {
  const n = p.passages.reduce((a, x) => a + x.qs.length, 0);
  if (n !== 25) errs.push(`[${p.id}] 小题数 ${n} != 25`);
  p.passages.forEach(ps => {
    if (!fs.existsSync(path.join(ROOT, ps.au.file))) errs.push(`[${p.id}] 音频缺失 ${ps.au.file}`);
    const want = AUNORM[ps.au.file], got = coreNorm(ps.song);
    if (want && got && want !== got && !want.includes(got) && !got.includes(want))
      errs.push(`[${p.id}] 音频与曲目不符：《${ps.song}》 -> ${ps.au.file}（${want}）`);
    ps.qs.forEach((x, i) => checkQ(x, p.id + '/' + ps.gid + '#' + i));
  });
});

console.log('题目总量：单题 %d + 题组小题 %d + 识谱 %d = %d',
  QBANK.length, GROUPS.reduce((a, g) => a + g.qs.length, 0), SCOREQ.length,
  QBANK.length + GROUPS.reduce((a, g) => a + g.qs.length, 0) + SCOREQ.length);
console.log('错误 %d 条：', errs.length);
errs.slice(0, +(process.env.AE||40)).forEach(e => console.log('  E', e));
console.log('告警 %d 条：', warns.length);
warns.slice(0, +(process.env.AW||25)).forEach(e => console.log('  W', e));
