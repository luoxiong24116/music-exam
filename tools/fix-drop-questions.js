// -*- coding: utf-8 -*-
// 修复题库：1) 修改《青少年管弦乐队指南》主奏乐器题；2) 删除作词/作曲题；3) 删除答案是歌曲的题
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function loadVar(file, varName) {
  const code = fs.readFileSync(file, 'utf8');
  const sandbox = {};
  vm.runInNewContext(code, sandbox);
  return sandbox[varName];
}

function isLyric(q) {
  return /作词|作曲|词作者|曲作者|词曲/.test(q.q || '');
}

function isSongAnswer(q) {
  const op = q.op || [], an = q.an;
  if (an == null || an < 0 || an >= op.length) return false;
  const ans = op[an];
  if (!/^《/.test(ans)) return false;
  // 排除非歌曲作品名
  if (/歌剧|电视剧|电影|交响诗|交响曲|舞剧|套曲|序曲|弦乐四重奏|协奏曲|管弦乐|进行曲|小夜曲/.test(ans)) return false;
  return true;
}

function shouldDrop(q) {
  return isLyric(q) || isSongAnswer(q);
}

// ============ 1. 修改《青少年管弦乐队指南》主奏乐器题 ============
function fixGuideQuestion(q) {
  // 目标：题干「主奏乐器」→「各声部演奏顺序」，B 选项调为正确顺序
  if (!/青少年管弦乐队指南/.test(q.q || '')) return false;
  if (!/主奏乐器/.test(q.q || '')) return false;
  q.q = q.q.replace('主奏乐器', '各声部演奏顺序');
  // 修正 B 选项顺序：木管组 → 铜管组 → 弓弦组 → 打击组 → 全奏
  const newB = '木管组、铜管组、弓弦组、打击组、全奏';
  if (q.op && q.op.some(o => /全奏、木管组/.test(o))) {
    const idx = q.op.findIndex(o => /全奏、木管组/.test(o));
    q.op[idx] = newB;
    // 答案索引不变（还在同一位置），但需确认 an 指向该位置
    if (q.an === idx) {
      // 正确，无需改 an
    }
    return true;
  }
  return false;
}

// ============ 主流程 ============
function processQbank(file) {
  const QBANK = loadVar(file, 'QBANK');
  const GROUPS = loadVar(file, 'GROUPS');

  let fixedGuide = 0;
  let delQB = 0;

  const newQB = [];
  QBANK.forEach(q => {
    if (fixGuideQuestion(q)) fixedGuide++;
    if (shouldDrop(q)) { delQB++; return; }
    newQB.push(q);
  });

  let delGq = 0, emptyG = 0;
  const newG = [];
  GROUPS.forEach(g => {
    const qs = g.qs || [];
    const remain = qs.filter(s => {
      if (shouldDrop(s)) { delGq++; return false; }
      return true;
    });
    if (qs.length > 0 && remain.length === 0) { emptyG++; return; } // 整组删除
    g.qs = remain;
    newG.push(g);
  });

  return { QBANK: newQB, GROUPS: newG, fixedGuide, delQB, delGq, emptyG };
}

function processPapers(file) {
  const PAPERS = loadVar(file, 'PAPERS2');
  let delP = 0;
  PAPERS.forEach(p => {
    const newPassages = [];
    (p.passages || []).forEach(pa => {
      const qs = pa.qs || [];
      const remain = qs.filter(s => {
        if (shouldDrop(s)) { delP++; return false; }
        return true;
      });
      if (remain.length === 0) return; // 空 passage 删除
      pa.qs = remain;
      newPassages.push(pa);
    });
    p.passages = newPassages;
  });
  return { PAPERS, delP };
}

// 序列化：保持原文件的变量声明格式
function serialize(obj, varName) {
  return 'var ' + varName + ' = ' + JSON.stringify(obj) + ';';
}

const qbankFile = path.join(ROOT, 'js/qbank.js');
const papersFile = path.join(ROOT, 'js/papers2.js');

// 备份
const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
fs.copyFileSync(qbankFile, path.join(ROOT, 'backup', `qbank.before-drop-${ts}.js`));
fs.copyFileSync(papersFile, path.join(ROOT, 'backup', `papers2.before-drop-${ts}.js`));

// 处理 qbank.js（QBANK + GROUPS 都在同一文件）
const r = processQbank(qbankFile);
let qbankOut = '/* 自动生成，请勿手改：node tools/gen2.js && node tools/gen3.js（本文件已由 gen4/gen5.js 增量追加教材新题） */\n'
  + 'var GROUPS = ' + JSON.stringify(r.GROUPS) + ';\n'
  + 'var QBANK = ' + JSON.stringify(r.QBANK) + ';\n';
fs.writeFileSync(qbankFile, qbankOut, 'utf8');

// 处理 papers2.js
const pr = processPapers(papersFile);
let papersOut = '/* 自动生成，请勿手改：node tools/genpapers.js */\n' + serialize(pr.PAPERS, 'PAPERS2') + ';\n';
fs.writeFileSync(papersFile, papersOut, 'utf8');

console.log('=== 处理结果 ===');
console.log('第42题修改（主奏乐器→各声部演奏顺序）:', r.fixedGuide, '处');
console.log('QBANK 删除作词/作曲+歌曲题:', r.delQB, '题（剩', r.QBANK.length, '题）');
console.log('GROUPS 删除小题:', r.delGq, '题（剩', r.GROUPS.length, '组，空组删除', r.emptyG, '个）');
console.log('PAPERS2 删除小题:', pr.delP, '题');
console.log('备份: backup/qbank.before-drop-' + ts + '.js, papers2.before-drop-' + ts + '.js');
