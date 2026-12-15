/* 错题「累计答对2次移除」逻辑测试：node tools/test-wrongbook.js
   直接测试核心语义（isWrong / saveLocalProg / mergeProg 的累计规则），
   不加载整个 student.html（避免 DOM 依赖）。语义须与 student.html 实现保持一致。 */
let pass = 0, fail = 0;
function eq(a, b, label) {
  if (JSON.stringify(a) === JSON.stringify(b)) { pass++; console.log('  ✓', label); }
  else { fail++; console.log('  ✗', label, '实际', JSON.stringify(a), '期望', JSON.stringify(b)); }
}
function ok(c, l) { eq(!!c, true, l); }

/* 与 student.html 一致的 PROG 语义：qid -> 累计答对次数 */
let PROG = {};
const store = {};
const DB = {
  localGet(sid){ try { return JSON.parse(store['mzzk_prac_' + sid] || '{}'); } catch(e){ return {}; } },
  localSet(sid, obj){ store['mzzk_prac_' + sid] = JSON.stringify(obj); }
};
const SID = 'S1';

/* —— 以下实现与 student.html 保持一致（复制语义） —— */
function isWrong(qid){ return (Number(PROG[qid]) || 0) < 2; }
function saveLocalProg(items){
  var p = DB.localGet(SID);
  items.forEach(function(x){
    var prev = Number(p[x.qid]) || 0;
    var next = x.ok ? prev + 1 : prev;
    p[x.qid] = next; PROG[x.qid] = next;
  });
  DB.localSet(SID, p);
}
function mergeProg(list){
  PROG = DB.localGet(SID);
  (list || []).forEach(function(r){
    if (!r || !r.qid) return;
    var cnt = (r.ok_cnt !== undefined && r.ok_cnt !== null) ? Number(r.ok_cnt) : (r.ok ? 1 : 0);
    var localCnt = Number(PROG[r.qid]) || 0;
    PROG[r.qid] = Math.max(localCnt, cnt);
  });
}

console.log('== 错题两次移除：累计语义 ==');
PROG = {}; Object.keys(store).forEach(k => delete store[k]);

saveLocalProg([{ qid: 'Q1', ok: true }]);
eq(PROG['Q1'], 1, '首次答对 → 次数=1');
eq(isWrong('Q1'), true, '答对1次仍是错题');

saveLocalProg([{ qid: 'Q1', ok: true }]);
eq(PROG['Q1'], 2, '再答对 → 次数=2');
eq(isWrong('Q1'), false, '答对2次移出错题集');

console.log('== 答错保持累计 ==');
PROG = {}; Object.keys(store).forEach(k => delete store[k]);
saveLocalProg([{ qid: 'Q2', ok: true }]);   /* 1 */
saveLocalProg([{ qid: 'Q2', ok: false }]);  /* 答错 */
eq(PROG['Q2'], 1, '答错后累计保持1');
eq(isWrong('Q2'), true, '答错后仍为错题');

console.log('== mergeProg：云端 ok_cnt 合并 ==');
PROG = {}; Object.keys(store).forEach(k => delete store[k]);
store['mzzk_prac_S1'] = '{}';
mergeProg([{ qid: 'Q3', ok: 1, ok_cnt: 2 }]);
eq(isWrong('Q3'), false, '云端 ok_cnt=2 → 移出');

PROG = { 'Q4': 1 };
mergeProg([{ qid: 'Q4', ok: 1, ok_cnt: 1 }]);
eq(PROG['Q4'], 1, '取较大值保持1');

console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
