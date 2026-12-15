/* =============================================================================
   Pet2D · 像素养成系宠物（学生端桌面挂件）
   依赖：pet-sprite.js（本地内置，零外网、零图片依赖，Canvas 程序化绘制）
   6 种宠物 × 10 成长阶段：cat/dog/dragon/bunny/fox/axolotl。
   系统宠物映射：cat→cat、dog→dog、rabbit→bunny、dragon→dragon。
   动画：待机呼吸帧、眨眼、蹦跳、转圈、低头（答错）、眯眼（摸头）、升级星光。
   与 Pet3D 接口完全一致（mount/set/emote/active/pause/resume），pet.js 无需改动。
   采用像素 Canvas，任何设备都能渲染（无需 WebGL），永不回退。
   ========================================================================== */
var Pet2D = (function () {
  var host = null, canvas = null, ctx = null;
  var ready = false, species = 'cat', stage = 0, raf = 0, lastT = 0, clock = 0;
  var anim = { blinkAt: 2.4, blink: 0, squint: 0, hop: 0, spin: 0, sad: 0, spark: 0, eat: 0, nod: 0 };

  /* 系统 petId → 像素 petId */
  var PID_MAP = { cat: 'cat', dog: 'dog', rabbit: 'bunny', dragon: 'dragon', fox: 'fox', axolotl: 'axolotl' };

  function px() { return (window.PixelPet && window.PixelPet.drawPet) ? window.PixelPet.drawPet : null; }

  /* ---------- 逐帧动画 ---------- */
  function tick(now) {
    if (!ready || !ctx) return;
    raf = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(tick);
    var dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;
    clock += dt;
    var t = clock;

    /* 待机动画帧：呼吸式 0/1 交替（约 1.6s 一周期） */
    var af = (Math.floor(t * 1.25) % 2) ? 1 : 0;
    /* 眨眼：短暂切换到 2 帧（眯眼），用 blink 控制 */
    if (t > anim.blinkAt) { anim.blink = 0.14; anim.blinkAt = t + 2.6 + Math.random() * 3.0; }
    if (anim.blink > 0) { anim.blink -= dt; af = 2; }

    /* 答错/悲伤：低头休息态 */
    var resting = anim.sad > 0;
    anim.sad = Math.max(0, anim.sad - dt);
    /* 摸头/眯眼：resting 且眨眼表现更柔和 */
    if (anim.squint > 0) { anim.squint -= dt; resting = true; }

    /* 转圈：旋转整个 canvas */
    if (anim.spin > 0) { anim.spin -= dt; }
    /* 蹦跳：垂直位移 */
    var hopY = 0;
    if (anim.hop > 0) {
      anim.hop -= dt;
      hopY = Math.max(0, Math.sin((1 - Math.max(0, anim.hop) / 0.85) * Math.PI)) * 0.12;
    }
    /* 点头 */
    anim.nod = Math.max(0, anim.nod - dt);
    var nodK = anim.nod > 0 ? Math.sin((1 - anim.nod / 0.62) * Math.PI) * 0.06 : 0;

    /* 绘制 */
    var draw = px();
    if (!draw) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    if (anim.spin > 0) {
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.sin(t * 8) * 0.25);
      ctx.translate(-canvas.width / 2, -canvas.height / 2);
    }
    if (hopY || nodK) ctx.translate(0, -hopY * canvas.height + nodK * canvas.height);
    draw(ctx, species, stage, af, resting, null, 0.82);
    ctx.restore();

    /* 升级/开心星光 */
    if (anim.spark > 0) {
      anim.spark -= dt;
      var a = Math.max(0, anim.spark / 1.5);
      ctx.save();
      ctx.globalAlpha = a;
      var cx = canvas.width / 2, cy = canvas.height * 0.22;
      for (var i = 0; i < 8; i++) {
        var ang = i / 8 * Math.PI * 2 + t * 2;
        var r = canvas.width * (0.28 + 0.06 * Math.sin(t * 5));
        ctx.fillStyle = i % 2 ? '#ffd45e' : '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, canvas.width * 0.022, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ---------- 对外接口（与 Pet3D 一致） ---------- */
  function mount(el, sp, lv) {
    if (!el || !px()) return false;
    host = el;
    try {
      var w = host.clientWidth || 78, h = host.clientHeight || 78;
      canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      canvas.style.imageRendering = 'pixelated';
      host.innerHTML = '';
      host.appendChild(canvas);
      ctx = canvas.getContext('2d');
      species = PID_MAP[sp] || 'cat';
      stage = Math.max(0, Math.min(9, lv || 0));
      ready = true;
      lastT = (window.performance && performance.now) ? performance.now() : Date.now();
      cancelAnimationFrame(raf);
      raf = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(tick);
      return true;
    } catch (e) {
      ready = false;
      try { host.innerHTML = ''; } catch (e2) {}
      return false;
    }
  }
  function set(sp, lv) {
    if (!ready || !host) return mount(document.getElementById('pet3d'), sp, lv);
    species = PID_MAP[sp] || 'cat';
    stage = Math.max(0, Math.min(9, lv || 0));
    return true;
  }
  function emote(name) {
    if (!ready) return false;
    if (name === 'happy') { anim.hop = 0.85; anim.spark = 1.4; anim.squint = 0.45; }
    else if (name === 'pat') { anim.squint = 1.1; anim.nod = 0.62; }
    else if (name === 'sad' || name === 'wrong') { anim.sad = 1.4; }
    else if (name === 'level') { anim.spin = 1.7; anim.spark = 2.2; anim.hop = 1.1; }
    else if (name === 'eat') { anim.eat = 0.9; anim.hop = 0.5; }
    else if (name === 'spin') { anim.spin = 1.3; }
    else if (name === 'nod') { anim.nod = 0.62; }
    else if (name === 'stretch') { anim.hop = 0.7; }
    return true;
  }
  function active() { return !!ready; }
  function pause() {
    if (raf && window.cancelAnimationFrame) cancelAnimationFrame(raf);
    raf = 0;
  }
  function resume() {
    if (!ready || raf) return;
    lastT = (window.performance && performance.now) ? performance.now() : Date.now();
    raf = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(tick);
  }

  return { mount: mount, set: set, emote: emote, active: active, pause: pause, resume: resume };
})();
window.Pet2D = Pet2D;
