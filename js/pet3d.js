/* =============================================================================
   Pet3D · 活起来的 3D 宠物（学生端桌面挂件）
   依赖：three.min.js（本地内置 r128，无外网依赖）
   全程序化建模：猫 / 狗 / 兔 / 龙，幼年 / 成长 / 成年三种体型。
   动画：呼吸、眨眼、摇尾、耳朵抖动、蹦跳、转圈、蹭头、失落、撒娇、升级星光。
   WebGL 不可用时 Pet.refresh() 自动回退到静态图，不影响做题。
   ========================================================================== */
var Pet3D = (function () {
  var host = null, renderer = null, scene = null, camera = null, root = null, P = {};
  var ready = false, species = 'cat', stage = 0, raf = 0, clock = 0, lastT = 0;
  var anim = { blinkAt: 2.4, blink: 0, squint: 0, hop: 0, spin: 0, nod: 0, sad: 0, spark: 0, eat: 0, flap: 0 };

  var PALETTE = {
    cat:    { body: 0xf4ae67, belly: 0xfff0d8, inner: 0xf3a2a8, nose: 0xe9878c, dark: 0x30424b, wing: 0xf4ae67 },
    dog:    { body: 0xecd3a3, belly: 0xfff7e6, inner: 0xc98c74, nose: 0x55433c, dark: 0x3d322c, wing: 0xecd3a3 },
    rabbit: { body: 0xf3e2e6, belly: 0xffffff, inner: 0xf2b6c5, nose: 0xe88ba3, dark: 0x4b3b46, wing: 0xf3e2e6 },
    dragon: { body: 0x88cfae, belly: 0xe8f7e2, inner: 0xf6c5a0, nose: 0x4d8f76, dark: 0x24483c, wing: 0x66bfa0 }
  };
  function T() { return window.THREE; }
  function artOf(lv) { lv = lv || 0; return lv <= 1 ? 0 : (lv <= 4 ? 1 : 2); }

  /* ---------- 基础几何 ---------- */
  function material(color, shine) {
    return new (T().MeshPhongMaterial)({ color: color, shininess: shine === undefined ? 8 : shine, specular: 0x333333 });
  }
  function ball(parent, r, m, x, y, z, sx, sy, sz, seg) {
    var g = new (T().SphereGeometry)(r, seg || 20, 14);
    var o = new (T().Mesh)(g, m);
    o.position.set(x || 0, y || 0, z || 0);
    if (sx) o.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
    parent.add(o);
    return o;
  }
  function cone(parent, r, h, m, x, y, z, rz, seg) {
    var o = new (T().Mesh)(new (T().ConeGeometry)(r, h, seg || 12), m);
    o.position.set(x || 0, y || 0, z || 0);
    if (rz) o.rotation.z = rz;
    parent.add(o);
    return o;
  }
  function tube(parent, rt, rb, h, m, x, y, z, rx, rz) {
    var o = new (T().Mesh)(new (T().CylinderGeometry)(rt, rb, h, 14), m);
    o.position.set(x || 0, y || 0, z || 0);
    if (rx) o.rotation.x = rx;
    if (rz) o.rotation.z = rz;
    parent.add(o);
    return o;
  }
  function disposeTree(obj) {
    if (!obj) return;
    obj.traverse(function (o) {
      if (o.geometry && o.geometry.dispose) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(function (m) { m.dispose && m.dispose(); });
        else if (o.material.dispose) o.material.dispose();
      }
    });
  }

  /* ---------- 建模 ---------- */
  function build(sp, lv) {
    var THREE = T();
    if (!THREE || !scene) return;
    if (root) { scene.remove(root); disposeTree(root); }
    species = PALETTE[sp] ? sp : 'cat';
    stage = lv || 0;
    var art = artOf(stage);
    var c = PALETTE[species];
    var bodyM = material(c.body, 6), bellyM = material(c.belly, 4), innerM = material(c.inner, 3);
    var darkM = material(c.dark, 20), whiteM = material(0xffffff, 22), shineM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    var noseM = material(c.nose, 10), wingM = material(c.wing, 6);
    P = {};

    root = new THREE.Group();
    scene.add(root);
    root.scale.setScalar([0.84, 0.97, 1.09][art]);

    /* 地面投影：让角色"站"得住 */
    var shadow = new THREE.Mesh(new THREE.CircleGeometry(0.72, 28),
      new THREE.MeshBasicMaterial({ color: 0x0b3b30, transparent: true, opacity: 0.16, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.84;
    root.add(shadow);
    P.shadow = shadow;

    /* 身体 / 肚皮 / 四肢 */
    var bs = [0.88, 1, 1.12][art];
    var hs = [1.14, 1, 0.96][art];
    P.body = ball(root, 0.7, bodyM, 0, -0.1, 0, bs, 0.92 * bs, 0.86 * bs);
    P.bodyBaseY = P.body.scale.y;
    P.belly = ball(root, 0.5, bellyM, 0, -0.16, 0.49, 0.78 * bs, 0.98 * bs, 0.4);
    P.bellyBaseY = P.belly.scale.y;
    P.legs = [];
    [[-0.38, -0.62, 0.33], [0.38, -0.62, 0.33], [-0.38, -0.62, -0.32], [0.38, -0.62, -0.32]].forEach(function (p) {
      P.legs.push(ball(root, 0.22, bodyM, p[0], p[1], p[2], 1, 0.82, 1.12));
    });
    P.arms = [];
    [-1, 1].forEach(function (s) {
      var a = ball(root, 0.23, bodyM, s * 0.65 * bs, -0.02, 0.22, 0.74, 1.18, 0.78);
      a.rotation.z = s * 0.45;
      P.arms.push(a);
    });

    /* 尾巴 */
    P.tail = new THREE.Group();
    P.tail.position.set(0, -0.34, -0.56 * bs);
    root.add(P.tail);
    if (species === 'rabbit') {
      ball(P.tail, 0.19, bellyM, 0, 0.08, -0.06, 1, 1, 1);
    } else {
      tube(P.tail, 0.075, 0.12, 0.66, bodyM, 0, 0.29, -0.03, -0.62, 0);
      ball(P.tail, 0.13, species === 'dragon' ? wingM : bellyM, 0, 0.56, -0.2);
      if (species === 'dragon') cone(P.tail, 0.09, 0.26, innerM, 0, 0.72, -0.24, 0.2, 8);
    }

    /* 头（独立 group，便于点头/歪头） */
    P.head = new THREE.Group();
    P.head.position.set(0, 0.6, 0.02);
    P.headBaseY = P.head.position.y;
    root.add(P.head);
    var h = ball(P.head, 0.6, bodyM, 0, 0, 0, hs, 0.93 * hs, 0.92 * hs);
    P.headBall = h;
    ball(P.head, 0.25, bellyM, 0, -0.16, 0.5, 1.1, 0.72, 0.72);
    ball(P.head, 0.075, noseM, 0, -0.11, 0.7, 1.2, 0.85, 0.7);
    var mouth = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 8, 20, Math.PI), darkM);
    mouth.position.set(0, -0.25, 0.65);
    mouth.rotation.z = Math.PI;
    P.head.add(mouth);
    P.mouth = mouth;
    P.cheeks = [];
    [-1, 1].forEach(function (s) {
      var cheek = ball(P.head, 0.13, innerM, s * 0.39, -0.14, 0.45, 1, 0.62, 0.4);
      cheek.material.transparent = true;
      cheek.material.opacity = 0.55;
      P.cheeks.push(cheek);
    });

    /* 眼睛：眼白 + 瞳孔 + 高光，眨眼靠缩放 group */
    P.eyes = [];
    [-1, 1].forEach(function (s) {
      var g = new THREE.Group();
      g.position.set(s * 0.245, 0.075, 0.48 * hs);
      P.head.add(g);
      ball(g, 0.145, whiteM, 0, 0, 0, 1, 1.08, 0.62);
      ball(g, 0.083, darkM, s * 0.012, -0.006, 0.09, 1, 1.12, 0.7);
      ball(g, 0.03, shineM, s * 0.045, 0.045, 0.15);
      P.eyes.push(g);
    });

    /* 耳朵 / 角 / 翅膀：物种特征 */
    P.ears = []; P.wings = [];
    var s;
    if (species === 'cat') {
      [-1, 1].forEach(function (s) {
        var ear = cone(P.head, 0.21, 0.42, bodyM, s * 0.4, 0.52, -0.02, -s * 0.16, 4);
        cone(P.head, 0.12, 0.26, innerM, s * 0.4, 0.51, 0.09, -s * 0.16, 4);
        P.ears.push(ear);
      });
    } else if (species === 'dog') {
      [-1, 1].forEach(function (s) {
        var ear = ball(P.head, 0.24, bodyM, s * 0.56, 0.0, -0.02, 0.62, 1.65, 0.5);
        ear.rotation.z = s * 0.28;
        var innerEar = ball(P.head, 0.15, innerM, s * 0.57, -0.02, 0.1, 0.55, 1.5, 0.4);
        innerEar.rotation.z = s * 0.28;
        P.ears.push(ear);
      });
    } else if (species === 'rabbit') {
      [-1, 1].forEach(function (s) {
        var ear = new THREE.Group();
        ear.position.set(s * 0.24, 0.46, -0.02);
        P.head.add(ear);
        ear.rotation.z = -s * 0.12;
        tube(ear, 0.13, 0.15, 0.76, bodyM, 0, 0.36, 0);
        ball(ear, 0.14, bodyM, 0, 0.74, 0, 1, 1.2, 0.75);
        tube(ear, 0.075, 0.09, 0.62, innerM, 0, 0.34, 0.1);
        P.ears.push(ear);
      });
    } else {
      [-1, 1].forEach(function (s) {
        P.ears.push(cone(P.head, 0.11, 0.44, bodyM, s * 0.4, 0.51, -0.06, -s * 0.3, 8));
      });
      [-1, 1].forEach(function (s) {
        var w = ball(root, 0.42, wingM, s * 0.78, 0.18, -0.36, 0.95, 1.35, 0.14);
        w.rotation.z = s * 0.48;
        P.wings.push(w);
      });
      for (var i = 0; i < 3; i++) {
        cone(root, 0.1, 0.3 - i * 0.04, innerM, 0, 0.24 - i * 0.28, -0.6, -0.2, 6);
      }
    }

    P.ears.forEach(function (e) { e._restZ = e.rotation.z || 0; });

    /* 开心时冒出的星星 */
    P.sparkles = [];
    var sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.95 });
    for (var i = 0; i < 9; i++) {
      var a = i / 9 * Math.PI * 2;
      var sp2 = ball(P.head, 0.055, sparkMat, Math.cos(a) * 0.82, 0.35 + Math.sin(a) * 0.55, 0.22);
      sp2.visible = false;
      P.sparkles.push(sp2);
    }
  }

  /* ---------- 逐帧动画 ---------- */
  function tick(now) {
    if (!ready || !renderer) return;
    raf = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(tick);
    var dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;
    clock += dt;
    var t = clock;

    /* 呼吸 */
    if (P.body) { P.body.scale.y = P.bodyBaseY * (1 + 0.028 * Math.sin(t * 2.1)); }
    if (P.belly) { P.belly.scale.y = P.bellyBaseY * (1 + 0.022 * Math.sin(t * 2.1)); }
    if (P.head) {
      var nodK = anim.nod > 0 ? Math.sin((1 - anim.nod / 0.62) * Math.PI) * 0.26 : 0;
      anim.nod = Math.max(0, anim.nod - dt);
      anim.sad = Math.max(0, anim.sad - dt);
      P.head.position.y = P.headBaseY + 0.02 * Math.sin(t * 2.1 + 0.6) - (anim.sad > 0 ? 0.09 : 0);
      P.head.rotation.z = 0.055 * Math.sin(t * 1.15) + nodK + (anim.sad > 0 ? -0.1 : 0);
      P.head.rotation.y = 0.09 * Math.sin(t * 0.7);
    }
    /* 尾巴摇 / 耳朵抖 / 翅膀扇 */
    if (P.tail) {
      P.tail.rotation.z = 0.34 * Math.sin(t * 2.5) + 0.08 * Math.sin(t * 5.1);
      P.tail.rotation.x = -0.1 + 0.12 * Math.sin(t * 1.7);
    }
    if (P.ears) P.ears.forEach(function (e, i) {
      e.rotation.z = (e._restZ || 0) + Math.sin(t * 1.9 + i) * 0.035 + (anim.sad > 0 ? (i ? -0.22 : 0.22) : 0);
    });
    if (P.wings) P.wings.forEach(function (w, i) {
      var base = (i ? 1 : -1) * 0.48;
      w.rotation.z = base + 0.18 * Math.sin(t * (anim.flap > 0 ? 14 : 2.2));
    });
    anim.flap = Math.max(0, anim.flap - dt);
    if (P.arms) P.arms.forEach(function (a, i) {
      a.rotation.z = (i ? 1 : -1) * (0.45 + 0.09 * Math.sin(t * 2.2 + i));
    });

    /* 眨眼 / 蹭头眯眼 */
    if (t > anim.blinkAt) { anim.blink = 0.16; anim.blinkAt = t + 2.4 + Math.random() * 3.2; }
    var eyeY = 1;
    if (anim.blink > 0) { anim.blink -= dt; eyeY = 0.08; }
    if (anim.squint > 0) { anim.squint -= dt; eyeY = Math.min(eyeY, 0.26); }
    if (P.eyes) P.eyes.forEach(function (e) { e.scale.y = eyeY; });
    if (P.cheeks) P.cheeks.forEach(function (c) { c.material.opacity = anim.squint > 0 ? 0.85 : 0.55; });

    /* 蹦跳 / 转圈 */
    if (anim.hop > 0) {
      anim.hop -= dt;
      var k = Math.max(0, Math.sin((1 - anim.hop / 0.85) * Math.PI));
      root.position.y = k * 0.3;
    } else root.position.y = 0;
    if (anim.spin > 0) {
      anim.spin -= dt;
      root.rotation.y += dt * 8;
      if (anim.spin <= 0) root.rotation.y = 0;
    }
    if (anim.spark > 0) {
      anim.spark -= dt;
      if (P.sparkles) P.sparkles.forEach(function (s, i) {
        s.visible = true;
        var a = i / P.sparkles.length * Math.PI * 2 + t * 2;
        s.position.x = Math.cos(a) * (0.8 + 0.12 * Math.sin(t * 5));
        s.position.y = 0.35 + Math.sin(a) * 0.55;
        s.material.opacity = Math.max(0, anim.spark / 1.5);
      });
    } else if (P.sparkles) P.sparkles.forEach(function (s) { s.visible = false; });
    if (anim.eat > 0) {
      anim.eat -= dt;
      if (P.mouth) P.mouth.scale.setScalar(1 + 0.5 * Math.sin(t * 18));
    } else if (P.mouth) P.mouth.scale.setScalar(1);

    renderer.render(scene, camera);
  }

  /* ---------- 对外接口 ---------- */
  function resize() {
    if (!renderer || !host) return;
    var w = host.clientWidth || 78, h = host.clientHeight || 78;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function mount(el, sp, lv) {
    var THREE = T();
    if (!el || !THREE) return false;
    host = el;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      host.innerHTML = '';
      host.appendChild(renderer.domElement);
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
      camera.position.set(0, 0.34, 4.35);
      camera.lookAt(0, 0.02, 0);
      scene.add(new THREE.HemisphereLight(0xffffff, 0xa8c9b8, 0.95));
      var key = new THREE.DirectionalLight(0xffffff, 0.78); key.position.set(2.5, 4, 5); scene.add(key);
      var fill = new THREE.DirectionalLight(0xcfe8ff, 0.32); fill.position.set(-3, 2, 2); scene.add(fill);
      resize();
      build(sp, lv);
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
    if (sp === species && (lv || 0) === stage) return true;
    build(sp, lv);
    return true;
  }
  function emote(name) {
    if (!ready) return false;
    if (name === 'happy') { anim.hop = 0.85; anim.spark = 1.4; anim.squint = 0.45; }
    else if (name === 'pat') { anim.squint = 1.1; anim.nod = 0.62; }
    else if (name === 'sad' || name === 'wrong') { anim.sad = 1.4; }
    else if (name === 'level') { anim.spin = 1.7; anim.spark = 2.2; anim.hop = 1.1; anim.flap = 1.7; }
    else if (name === 'eat') { anim.eat = 0.9; anim.hop = 0.5; }
    else if (name === 'spin') { anim.spin = 1.3; anim.flap = 1.3; }
    else if (name === 'nod') { anim.nod = 0.62; }
    else if (name === 'stretch') { anim.hop = 0.7; anim.flap = 0.8; }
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
  window.addEventListener && window.addEventListener('resize', resize);

  return { mount: mount, set: set, emote: emote, active: active, pause: pause, resume: resume, resize: resize };
})();
window.Pet3D = Pet3D;
