// 导入含图片的看图题（8道），追加到 qbank.js 的 QBANK 数组
const fs = require('fs');
const path = '/Users/mac/WorkBuddy/音乐中考模拟试题/js/qbank.js';

// 新题数据（题干带图用 img 字段，相对路径指向 img/qpic/）
const newQuestions = [
  {
    id: 'Q02864', t: 'C',
    q: '观察下图，演员演奏的乐器是（　），它的音色浑厚而丰满，擅长演奏抒情的旋律。',
    op: ['大提琴', '小提琴', '中提琴', '低音贝斯'],
    an: 0,
    ex: '正确答案：大提琴。图中为坐姿演奏、夹于两腿间的拉弦乐器，琴体较大，音色浑厚丰满，是大提琴的标志性特征。',
    src: '七上 第4单元 · 乐器音色',
    kp: '乐器音色',
    bk: '7A', u: 4, focus: true, lv: 1,
    img: 'img/qpic/cello.png'
  },
  {
    id: 'Q02865', t: 'Y',
    q: '识读下面的乐谱（《光荣少年》），乐谱中第一小节和第三小节出现的常用音乐记号分别是（　）。',
    op: ['保持音、重音', '渐弱、重音', '重音、振音', '重音、保持音'],
    an: 3,
    ex: '正确答案：重音、保持音。第一小节音符上方为“＞”重音记号，第三小节音符上方为短横线“—”保持音记号。',
    src: '七上 第1单元 · 音乐记号',
    kp: '乐理',
    bk: '7A', u: 1, focus: true, lv: 2,
    img: 'img/qpic/guangrong_score.png'
  },
  {
    id: 'Q02866', t: 'Y',
    q: '对比观察下面的乐谱，歌曲低声部的节奏相比较高声部的节奏更加（　）。',
    op: ['密集', '疏松', '高亢', '低沉'],
    an: 1,
    ex: '正确答案：疏松。低声部音符时值较长、间距较大，节奏相对高声部更加疏松。',
    src: '七上 第1单元 · 节奏',
    kp: '乐理',
    bk: '7A', u: 1, focus: true, lv: 2,
    img: 'img/qpic/duibi_score.png'
  },
  {
    id: 'Q02867', t: 'Y',
    q: '观察下面乐谱的第三小节，位于第二、三拍上的节奏型名称为（　）。',
    op: ['切分节奏', '附点节奏', '二八节奏', '八十六节奏'],
    an: 0,
    ex: '正确答案：切分节奏。第二、三拍为“中间长、两头短”的节奏组合，属于切分节奏。',
    src: '七上 第1单元 · 节奏',
    kp: '乐理',
    bk: '7A', u: 1, focus: true, lv: 2,
    img: 'img/qpic/jiezou_score.png'
  },
  {
    id: 'Q02868', t: 'Y',
    q: '观察下面乐谱的倒数第二小节，出现的特殊节奏型名称为（　）。',
    op: ['三连音', '三十六', '前十六后八', '四十六'],
    an: 0,
    ex: '正确答案：三连音。倒数第二小节中三个音符在相同时值内均匀奏出，标注“3”记号，为三连音节奏。',
    src: '七上 第1单元 · 节奏',
    kp: '乐理',
    bk: '7A', u: 1, focus: true, lv: 2,
    img: 'img/qpic/sanlianyin_score.png'
  },
  {
    id: 'Q02869', t: 'Y',
    q: '识读下面的乐谱，乐谱中第一小节和第三小节出现的常用音乐记号分别是（　）。',
    op: ['保持音、重音', '渐弱、重音', '重音、振音', '重音、保持音'],
    an: 3,
    ex: '正确答案：重音、保持音。第一小节为“＞”重音记号，第三小节音符上方为短横线“—”保持音记号。',
    src: '七上 第1单元 · 音乐记号',
    kp: '乐理',
    bk: '7A', u: 1, focus: true, lv: 2,
    img: 'img/qpic/shidu39_score.png'
  },
  {
    id: 'Q02870', t: 'Y',
    q: '识读下面的乐谱，这首歌曲运用的旋律创作手法是（　）。',
    op: ['换头合尾', '同头同尾', '同头换尾', '鱼咬尾'],
    an: 2,
    ex: '正确答案：同头换尾。各乐句开头旋律相同（同头），结尾发生变化（换尾），是“同头换尾”的创作手法。',
    src: '七上 第1单元 · 旋律手法',
    kp: '乐理',
    bk: '7A', u: 1, focus: true, lv: 2,
    img: 'img/qpic/shidu40_score.png'
  },
  {
    id: 'Q02871', t: 'Y',
    q: '观察下面的乐谱，谱中出现的力度记号有（　）。',
    op: ['中弱、弱、渐弱、很弱', '中强、弱、渐强、很强', '中强、强、渐弱、很弱', '中强、强、渐强、很强'],
    an: 3,
    ex: '正确答案：中强、强、渐强、很强。谱中依次出现 mf（中强）、f（强）、渐强记号、ff（很强）。',
    src: '七上 第4单元 · 力度记号',
    kp: '乐理',
    bk: '7A', u: 4, focus: true, lv: 2,
    img: 'img/qpic/lidu_score.png'
  }
];

// 读取 qbank.js，在 QBANK 数组结尾 }]; 前插入
let s = fs.readFileSync(path, 'utf8');
const marker = 'Q02863';
const idx = s.lastIndexOf(marker);
if (idx < 0) {
  console.error('未找到 Q02863 标记');
  process.exit(1);
}
// 找到 Q02863 题目对象的结束位置（"lv":1} 之后）
const tailIdx = s.indexOf('}];', idx);
if (tailIdx < 0) {
  console.error('未找到 QBANK 结尾 }];');
  process.exit(1);
}

// 拼接新题 JSON
const newJson = newQuestions.map(q => JSON.stringify(q)).join(',');

// 在 }]; 前插入：先闭合前一道题的 }，再追加新题
// tailIdx 指向 "}];" 的 }，即 Q02863 的最后一个 }
const insertPos = tailIdx + 1; // 在 } 之后、]; 之前插入 ,新题
const before = s.slice(0, insertPos);
const after = s.slice(insertPos);
const newS = before + ',' + newJson + after;

fs.writeFileSync(path, newS, 'utf8');
console.log('已导入', newQuestions.length, '道看图题，编号 Q02864~Q02871');
console.log('插入位置:', insertPos);
