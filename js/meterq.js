/* ============================================================================
   简谱辨拍号题（METERQ）
   ----------------------------------------------------------------------------
   给出几小节简谱，谱面故意不标拍号（spec.hideMeter=true），
   让学生根据每小节的音符时值总和判断拍号。
   由 js/notation.js 的 jianpu() 渲染为矢量简谱，清晰可缩放。
   ========================================================================== */
var METERQ = [
 {
  "id":"M001","t":"S","bk":"","kp":"节奏节拍","lv":1,"u":0,"focus":true,
  "q":"观察下面的简谱（谱面未标拍号），根据每小节的音符时值判断，这段简谱是几几拍？",
  "score":{"type":"jianpu","spec":{"key":"1=C","meter":"2/4","hideMeter":true,"bars":[1,3,5],
    "notes":[
      {"p":"1","d":1,"oct":0,"dot":false,"rest":false},{"p":"2","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"3","d":1,"oct":0,"dot":false,"rest":false},{"p":"5","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"6","d":1,"oct":0,"dot":false,"rest":false},{"p":"5","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"3","d":1,"oct":0,"dot":false,"rest":false},{"p":"1","d":1,"oct":0,"dot":false,"rest":false}
    ]}},
  "op":["2/4 拍","3/4 拍","4/4 拍","6/8 拍"],"an":0,
  "ex":"每小节有两个四分音符，时值相加为 2 拍，以四分音符为一拍，故为 2/4 拍。",
  "src":"教材简谱 · 拍号判断"
 },
 {
  "id":"M002","t":"S","bk":"","kp":"节奏节拍","lv":1,"u":0,"focus":true,
  "q":"观察下面的简谱（谱面未标拍号），根据每小节的音符时值判断，这段简谱是几几拍？",
  "score":{"type":"jianpu","spec":{"key":"1=C","meter":"3/4","hideMeter":true,"bars":[2,5],
    "notes":[
      {"p":"1","d":1,"oct":0,"dot":false,"rest":false},{"p":"3","d":1,"oct":0,"dot":false,"rest":false},{"p":"5","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"6","d":1,"oct":0,"dot":false,"rest":false},{"p":"5","d":1,"oct":0,"dot":false,"rest":false},{"p":"3","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"2","d":1,"oct":0,"dot":false,"rest":false},{"p":"1","d":1,"oct":0,"dot":false,"rest":false},{"p":"5","d":1,"oct":-1,"dot":false,"rest":false}
    ]}},
  "op":["2/4 拍","3/4 拍","4/4 拍","6/8 拍"],"an":1,
  "ex":"每小节有三个四分音符，时值相加为 3 拍，故为 3/4 拍。",
  "src":"教材简谱 · 拍号判断"
 },
 {
  "id":"M003","t":"S","bk":"","kp":"节奏节拍","lv":1,"u":0,"focus":true,
  "q":"观察下面的简谱（谱面未标拍号），根据每小节的音符时值判断，这段简谱是几几拍？",
  "score":{"type":"jianpu","spec":{"key":"1=C","meter":"4/4","hideMeter":true,"bars":[3],
    "notes":[
      {"p":"1","d":1,"oct":0,"dot":false,"rest":false},{"p":"2","d":1,"oct":0,"dot":false,"rest":false},{"p":"3","d":1,"oct":0,"dot":false,"rest":false},{"p":"5","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"6","d":1,"oct":0,"dot":false,"rest":false},{"p":"5","d":1,"oct":0,"dot":false,"rest":false},{"p":"3","d":1,"oct":0,"dot":false,"rest":false},{"p":"1","d":1,"oct":0,"dot":false,"rest":false}
    ]}},
  "op":["2/4 拍","3/4 拍","4/4 拍","6/8 拍"],"an":2,
  "ex":"每小节有四个四分音符，时值相加为 4 拍，故为 4/4 拍。",
  "src":"教材简谱 · 拍号判断"
 },
 {
  "id":"M004","t":"S","bk":"","kp":"节奏节拍","lv":2,"u":0,"focus":true,
  "q":"观察下面的简谱（谱面未标拍号），注意音符下方的减时线，判断这段简谱是几几拍？",
  "score":{"type":"jianpu","spec":{"key":"1=C","meter":"3/8","hideMeter":true,"bars":[2,5],
    "notes":[
      {"p":"1","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"2","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"3","d":0.5,"oct":0,"dot":false,"rest":false},
      {"p":"5","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"3","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"2","d":0.5,"oct":0,"dot":false,"rest":false},
      {"p":"1","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"6","d":0.5,"oct":-1,"dot":false,"rest":false},{"p":"5","d":0.5,"oct":-1,"dot":false,"rest":false}
    ]}},
  "op":["2/4 拍","3/4 拍","3/8 拍","6/8 拍"],"an":2,
  "ex":"每小节有三个八分音符（带一条减时线），以八分音符为一拍共 3 拍，故为 3/8 拍。",
  "src":"教材简谱 · 拍号判断"
 },
 {
  "id":"M005","t":"S","bk":"","kp":"节奏节拍","lv":2,"u":0,"focus":true,
  "q":"观察下面的简谱（谱面未标拍号），数一数每小节有几个八分音符，判断这段简谱是几几拍？",
  "score":{"type":"jianpu","spec":{"key":"1=C","meter":"6/8","hideMeter":true,"bars":[5],
    "notes":[
      {"p":"1","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"2","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"3","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"5","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"6","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"5","d":0.5,"oct":0,"dot":false,"rest":false},
      {"p":"3","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"2","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"1","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"2","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"3","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"1","d":0.5,"oct":0,"dot":false,"rest":false}
    ]}},
  "op":["2/4 拍","3/4 拍","3/8 拍","6/8 拍"],"an":3,
  "ex":"每小节有六个八分音符，以八分音符为一拍共 6 拍，故为 6/8 拍。",
  "src":"教材简谱 · 拍号判断"
 },
 {
  "id":"M006","t":"S","bk":"","kp":"节奏节拍","lv":2,"u":0,"focus":true,
  "q":"观察下面的简谱（谱面未标拍号），把每小节的时值相加，判断这段简谱是几几拍？",
  "score":{"type":"jianpu","spec":{"key":"1=C","meter":"2/4","hideMeter":true,"bars":[2,5],
    "notes":[
      {"p":"1","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"2","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"3","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"5","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"6","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"5","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"3","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"2","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"1","d":1,"oct":0,"dot":false,"rest":false}
    ]}},
  "op":["2/4 拍","3/4 拍","4/4 拍","3/8 拍"],"an":0,
  "ex":"每小节为两个八分音符加一个四分音符，时值相加为 2 拍，故为 2/4 拍。",
  "src":"教材简谱 · 拍号判断"
 },
 {
  "id":"M007","t":"S","bk":"","kp":"节奏节拍","lv":2,"u":0,"focus":true,
  "q":"观察下面的简谱（谱面未标拍号），注意其中有二分音符，判断这段简谱是几几拍？",
  "score":{"type":"jianpu","spec":{"key":"1=C","meter":"4/4","hideMeter":true,"bars":[3],
    "notes":[
      {"p":"1","d":1,"oct":0,"dot":false,"rest":false},{"p":"2","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"3","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"5","d":2,"oct":0,"dot":false,"rest":false},
      {"p":"6","d":1,"oct":0,"dot":false,"rest":false},{"p":"5","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"3","d":0.5,"oct":0,"dot":false,"rest":false},{"p":"1","d":2,"oct":0,"dot":false,"rest":false}
    ]}},
  "op":["2/4 拍","3/4 拍","4/4 拍","6/8 拍"],"an":2,
  "ex":"每小节为 1 + 0.5 + 0.5 + 2 = 4 拍，故为 4/4 拍。",
  "src":"教材简谱 · 拍号判断"
 },
 {
  "id":"M008","t":"S","bk":"","kp":"节奏节拍","lv":2,"u":0,"focus":true,
  "q":"观察下面的简谱（谱面未标拍号），注意其中的休止符也占时值，判断这段简谱是几几拍？",
  "score":{"type":"jianpu","spec":{"key":"1=C","meter":"3/4","hideMeter":true,"bars":[2,5],
    "notes":[
      {"p":"1","d":1,"oct":0,"dot":false,"rest":false},{"p":"0","d":1,"oct":0,"dot":false,"rest":true},{"p":"5","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"3","d":1,"oct":0,"dot":false,"rest":false},{"p":"2","d":1,"oct":0,"dot":false,"rest":false},{"p":"1","d":1,"oct":0,"dot":false,"rest":false},
      {"p":"5","d":1,"oct":0,"dot":false,"rest":false},{"p":"0","d":1,"oct":0,"dot":false,"rest":true},{"p":"3","d":1,"oct":0,"dot":false,"rest":false}
    ]}},
  "op":["2/4 拍","3/4 拍","4/4 拍","3/8 拍"],"an":1,
  "ex":"每小节三个音符（含一个四分休止符），时值相加为 3 拍，故为 3/4 拍。休止符同样占时值。",
  "src":"教材简谱 · 拍号判断"
 }
];
