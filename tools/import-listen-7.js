// 导入 7 道确定曲名的聆听题，建成聆听题组
const fs = require('fs');

const BK_CN = { '7A': '七上', '7B': '七下', '8A': '八上', '8B': '八下', '9A': '九上', 'EXAM': '真题' };

// 7 道题：id, n(曲名), bk, u, kp, au.file, au.song, 子题
const groups = [
  {
    n: '阳春白雪',
    bk: '7A', u: 3, kp: ['乐器音色'],
    au: { file: 'audio/补充/阳春白雪.mp3', song: '阳春白雪', variant: '', label: '主题片段' },
    qs: [{
      q: '聆听音乐，这是我国著名古曲《阳春白雪》片段。这段音乐充分运用了（　）的泛音演奏技巧，表现了清新高雅的情致',
      op: ['扬琴', '古琴', '古筝', '琵琶'],
      an: 3,
      ex: '正确答案：琵琶。《阳春白雪》为琵琶文曲，运用泛音技巧表现清新高雅情致。',
      src: '七上 第3单元 · 乐器音色',
      kp: '乐器音色', lv: 1
    }]
  },
  {
    n: '翻身的日子',
    bk: '7A', u: 3, kp: ['文化意蕴'],
    au: { file: 'audio/七上/翻身的日子.mp3', song: '翻身的日子', variant: '', label: '主题片段' },
    qs: [{
      q: '地域文化赋予音乐独特的风格印记，聆听音频作品《欢欣的日子》，结合中国各地区音乐风格特征判断，该片段具有（　）地区的音乐风格',
      op: ['西南', '陕北', '江苏', '江南'],
      an: 1,
      ex: '正确答案：陕北。《欢欣的日子》（《翻身的日子》）朱践耳曲，陕北音乐风格。',
      src: '七上 第3单元 · 文化意蕴',
      kp: '文化意蕴', lv: 1
    }]
  },
  {
    n: '惊愕交响曲',
    bk: '7A', u: 4, kp: ['乐器组'],
    au: { file: 'audio/补充/惊愕交响曲.mp3', song: '惊愕交响曲', variant: '', label: '主题片段' },
    qs: [{
      q: '不同乐器组的音色特点是塑造音乐情绪的关键元素。聆听音频作品《惊愕交响曲》片段，其中那段轻快活泼、富有灵动性的旋律，其音色出自于（　）乐器组',
      op: ['铜管', '吹管', '弓弦', '打击'],
      an: 2,
      ex: '正确答案：弓弦乐器组。《惊愕交响曲》海顿作，轻快活泼旋律出自弓弦乐器组。',
      src: '七上 第4单元 · 乐器组',
      kp: '乐器组', lv: 1
    }]
  },
  {
    n: '图画展览会-富人',
    bk: 'EXAM', u: 0, kp: ['综合鉴赏'],
    au: { file: 'audio/补充/图画展览会-富人.mp3', song: '图画展览会（富人主题）', variant: '', label: '主题片段' },
    qs: [{
      q: '聆听《图画展览会》中“两个犹太人”中“富人”主题音乐，该音乐主要描绘的是（　）富人形象',
      op: ['快乐开心的', '傲慢粗暴的', '聪明机灵的', '勤劳善良的'],
      an: 1,
      ex: '正确答案：傲慢粗暴的。《图画展览会》穆索尔斯基，“富人”主题描绘傲慢粗暴的富人形象。',
      src: '真题 · 综合鉴赏',
      kp: '综合鉴赏', lv: 1
    }]
  },
  {
    n: '图画展览会-穷人',
    bk: 'EXAM', u: 0, kp: ['综合鉴赏'],
    au: { file: 'audio/补充/图画展览会-穷人.mp3', song: '图画展览会（穷人主题）', variant: '', label: '主题片段' },
    qs: [{
      q: '聆听《图画展览会》中“两个犹太人”中“穷人”主题音乐，该音乐主要描绘的是（　）穷人形象',
      op: ['机灵神经质的', '傲慢粗暴的', '慵懒闲散的', '善良勇敢的'],
      an: 0,
      ex: '正确答案：机灵神经质的。“穷人”主题描绘机灵神经质的穷人形象。',
      src: '真题 · 综合鉴赏',
      kp: '综合鉴赏', lv: 1
    }]
  },
  {
    n: '在灿烂阳光下',
    bk: 'EXAM', u: 0, kp: ['音乐常识'],
    au: { file: 'audio/补充/在灿烂阳光下.mp3', song: '在灿烂阳光下', variant: '', label: '主题片段' },
    qs: [{
      q: '聆听歌曲《在灿烂阳光下》片段，它适合用（　）情绪演唱',
      op: ['深情坚毅的', '坚定有力的', '抒情优美的', '欢快活泼的'],
      an: 0,
      ex: '正确答案：深情坚毅的。《在灿烂阳光下》表达对党的深情，适合深情坚毅的情绪演唱。',
      src: '真题 · 音乐常识',
      kp: '音乐常识', lv: 1
    }]
  },
  {
    n: '百鸟朝凤',
    bk: '7A', u: 3, kp: ['乐器音色'],
    au: { file: 'audio/七下/百鸟朝凤.mp3', song: '百鸟朝凤', variant: '', label: '主题片段' },
    qs: [{
      q: '聆听音乐片段，下列最符合乐曲意境的曲名是',
      op: ['《赛马》', '《百鸟朝凤》', '《空山鸟语》', '《催马扬鞭运粮忙》'],
      an: 1,
      ex: '正确答案：《百鸟朝凤》。唢呐独奏曲《百鸟朝凤》，模仿百鸟鸣叫的意境。',
      src: '七上 第3单元 · 乐器音色',
      kp: '乐器音色', lv: 1
    }]
  }
];

// 读取现有 qbank.js，找 GROUPS 数组结尾插入
function readFile(p) { return fs.readFileSync(p, 'utf8'); }

// 备份
const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
fs.copyFileSync('js/qbank.js', `backup/qbank-before-listen7-${ts}.js`);
fs.copyFileSync('src/qbank.js', `backup/src-qbank-before-listen7-${ts}.js`);

for (const file of ['js/qbank.js', 'src/qbank.js']) {
  let s = readFile(file);
  // 找 GROUPS 数组结尾：GROUPS 在 QBANK 之前
  const qbIdx = s.indexOf('var QBANK');
  if (qbIdx === -1) { console.error(file, '未找到 QBANK'); continue; }
  // GROUPS 数组结束是 QBANK 前的 '];'
  const groupsEnd = s.lastIndexOf('];', qbIdx);
  if (groupsEnd === -1) { console.error(file, '未找到 GROUPS 结尾'); continue; }

  // 构建新题组 JSON
  const newGroups = groups.map((g, i) => {
    const id = 'G0' + (234 + i);
    return {
      id,
      bk: g.bk,
      bc: BK_CN[g.bk] || g.bk,
      u: g.u,
      focus: true,
      kp: g.kp,
      n: g.n,
      variant: '',
      au: g.au,
      qs: g.qs
    };
  });

  const jsonArr = newGroups.map(g => JSON.stringify(g)).join(',');
  // 插入到 GROUPS 数组末尾（groupsEnd 的 ] 之前）
  s = s.slice(0, groupsEnd) + ',' + jsonArr + s.slice(groupsEnd);
  fs.writeFileSync(file, s, 'utf8');
  console.log(file, '已插入', newGroups.length, '个题组');
}

// 验证
const vm = require('vm');
const code = readFile('js/qbank.js');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(code, ctx);
console.log('GROUPS 总数:', ctx.GROUPS.length);
const newG = ctx.GROUPS.filter(g => parseInt(g.id.slice(1)) >= 234);
console.log('新题组:', newG.map(g => g.id + '=' + g.n + ' -> ' + g.au.file).join('\n  '));
