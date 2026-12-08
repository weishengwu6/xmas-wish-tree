
  // ---------- 生成随机雪花 ----------
  const flakes = ["❄", "❅", "❆", "✻", "•"];
  for (let i = 0; i < 60; i++) {
    const s = document.createElement("div");
    s.className = "snowflake";
    s.textContent = flakes[Math.floor(Math.random() * flakes.length)];
    s.style.left = Math.random() * 100 + "vw";
    s.style.fontSize = 8 + Math.random() * 16 + "px";
    s.style.opacity = 0.4 + Math.random() * 0.6;
    s.style.animationDuration = 5 + Math.random() * 10 + "s";
    s.style.animationDelay = -Math.random() * 15 + "s";
    document.body.appendChild(s);
  }

  // ================= 3D 旋转圣诞树（点云 + 透视投影） =================
  const tc = document.getElementById("tree3d");
  const tctx = tc.getContext("2d");
  const DPR = Math.min(devicePixelRatio || 1, 2);
  const TW = 380, TH = 460;
  tc.width = TW * DPR;
  tc.height = TH * DPR;
  tctx.scale(DPR, DPR);

  // 显示尺寸随视口等比缩放（逻辑坐标始终为 TW×TH，绘制/命中检测不受影响）
  function fitTree() {
    const g = document.querySelector(".greeting");
    const greetH = g ? g.offsetHeight : 60;
    const marginH = g ? parseFloat(getComputedStyle(g).marginTop) || 0 : 0;
    const actions = document.getElementById("cloudbar");
    const actionsH = actions.offsetHeight + (parseFloat(getComputedStyle(actions).marginTop) || 0);
    const availH = Math.max(200, innerHeight - greetH - marginH - actionsH - 40);
    const availW = Math.max(200, innerWidth - 24);
    const s = Math.min(1, availW / TW, availH / TH);
    tc.style.width = TW * s + "px";
    tc.style.height = TH * s + "px";
  }
  fitTree();
  addEventListener("resize", fitTree);
  addEventListener("load", fitTree);
  // 祝福语换行/变高时自动重算
  if (window.ResizeObserver) {
    const sceneObserver = new ResizeObserver(fitTree);
    sceneObserver.observe(document.querySelector(".greeting"));
    sceneObserver.observe(document.getElementById("cloudbar"));
  }

  const CX = TW / 2;
  const GROUND = TH - 64;            // 树底 y 坐标（下移预留雪地空间，避免画布裁切）
  const TREE_H = 300;                // 树高
  const TOP = GROUND - TREE_H;       // 树顶 y 坐标

  // 三层锥形树冠：[起始高度比例, 结束高度比例, 最大半径]
  const TIERS = [
    [0.00, 0.40, 62],
    [0.30, 0.70, 98],
    [0.60, 1.00, 132],
  ];

  function coneRadius(y) {
    const t = (y - TOP) / TREE_H;
    let r = 0;
    for (const [t0, t1, maxR] of TIERS) {
      if (t >= t0 && t <= t1) r = Math.max(r, ((t - t0) / (t1 - t0)) * maxR);
    }
    return r;
  }

  const LIGHT_COLORS = ["#ff5252", "#ffd740", "#40c4ff", "#69f0ae", "#ff4081", "#e040fb"];
  const BALL_COLORS = ["#e53935", "#fbc02d", "#ab47bc", "#1e88e5", "#ff7043", "#26a69a"];
  const pts = [];

  // 树叶点云：底部更密
  for (let i = 0; i < 700; i++) {
    const y = TOP + Math.pow(Math.random(), 0.8) * TREE_H;
    const r = coneRadius(y) * (0.55 + Math.random() * 0.45);
    const a = Math.random() * Math.PI * 2;
    pts.push({
      type: "leaf",
      x: Math.cos(a) * r, y, z: Math.sin(a) * r,
      size: 1.6 + Math.random() * 1.8,
      color: `hsl(${118 + Math.random() * 22}, ${42 + Math.random() * 26}%, ${16 + Math.random() * 22}%)`,
    });
  }
  // 闪烁彩灯
  for (let i = 0; i < 36; i++) {
    const y = TOP + 14 + Math.random() * (TREE_H - 24);
    const r = coneRadius(y) * (0.6 + Math.random() * 0.4);
    const a = Math.random() * Math.PI * 2;
    pts.push({
      type: "light",
      x: Math.cos(a) * r, y, z: Math.sin(a) * r,
      size: 2 + Math.random() * 1.4,
      color: LIGHT_COLORS[(Math.random() * LIGHT_COLORS.length) | 0],
      phase: Math.random() * Math.PI * 2,
      speed: 2 + Math.random() * 3,
    });
  }
  // 装饰彩球
  for (let i = 0; i < 16; i++) {
    const y = TOP + 22 + Math.random() * (TREE_H - 40);
    const r = coneRadius(y) * (0.7 + Math.random() * 0.3);
    const a = Math.random() * Math.PI * 2;
    pts.push({
      type: "ball",
      x: Math.cos(a) * r, y, z: Math.sin(a) * r,
      size: 3.5 + Math.random() * 2.5,
      color: BALL_COLORS[(Math.random() * BALL_COLORS.length) | 0],
    });
  }
  // 金色挂饰彩带（螺旋缠绕树身）
  for (let i = 0; i <= 110; i++) {
    const u = i / 110;
    const y = TOP + 10 + u * (TREE_H - 18);
    const a = u * Math.PI * 2 * 3.4;
    const r = coneRadius(y) + 4;
    pts.push({
      type: "garland",
      x: Math.cos(a) * r, y, z: Math.sin(a) * r,
      size: 1.6, color: "#ffd54f",
      phase: u * 22, speed: 1.4,
    });
  }
  // 树干
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2;
    pts.push({
      type: "trunk",
      x: Math.cos(a) * 9, y: GROUND + Math.random() * 26, z: Math.sin(a) * 9,
      size: 2.4,
      color: `hsl(24, ${38 + Math.random() * 14}%, ${20 + Math.random() * 12}%)`,
    });
  }

  let rot = 0;
  const CAM = 900;   // 相机距离：越大透视越弱

  function drawStarPath(cx, cy, outer, inner, a0) {
    tctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = a0 + (Math.PI * i) / 5 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) tctx.moveTo(x, y); else tctx.lineTo(x, y);
    }
    tctx.closePath();
  }

  function treeLoop(now) {
    const time = now / 1000;
    rot += 0.010;
    tctx.clearRect(0, 0, TW, TH);

    // 雪地
    tctx.save();
    tctx.translate(CX, GROUND + 32);
    tctx.scale(1, 0.2);
    const sg = tctx.createRadialGradient(0, 0, 8, 0, 0, 155);
    sg.addColorStop(0, "rgba(255,255,255,.9)");
    sg.addColorStop(0.65, "rgba(205,220,235,.28)");
    sg.addColorStop(1, "rgba(255,255,255,0)");
    tctx.fillStyle = sg;
    tctx.beginPath();
    tctx.arc(0, 0, 155, 0, Math.PI * 2);
    tctx.fill();
    tctx.restore();

    // 绕 Y 轴旋转 + 透视投影，按深度排序（远者优先绘制）
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const order = [];
    for (const p of pts) {
      const x = p.x * cos - p.z * sin;
      const z = p.x * sin + p.z * cos;
      const s = CAM / (CAM - z);
      order.push({ p, sx: CX + x * s, sy: GROUND + (p.y - GROUND) * s, s, z });
    }
    // 挂上树的礼物/照片：随树一起旋转、参与深度排序
    itemScreen.clear();
    for (const it of hangItems) {
      const y = TOP + it.yNorm * TREE_H;
      const r = coneRadius(y) + 7;                       // 挂在树冠外侧一点
      const lx0 = Math.cos(it.theta) * r, lz0 = Math.sin(it.theta) * r;
      const wx = lx0 * cos - lz0 * sin;
      const wz = lx0 * sin + lz0 * cos;
      const s = CAM / (CAM - wz);
      const sx = CX + wx * s;
      const sy = GROUND + (y - GROUND) * s;
      order.push({ it, sx, sy, s, z: wz });
      // 记录屏幕位置用于点击命中（命中点取挂件中心偏下）
      itemScreen.set(it.id, {
        sx,
        sy: sy + (it.kind === "gift" ? 14 * s : 22 * s),
        r: Math.max(18 * s, 14),
      });
    }
    order.sort((a, b) => a.z - b.z);

    for (const o of order) {
      const { sx, sy, s } = o;
      if (o.it) { drawHangItem(o.it, sx, sy, s, o.z, time); continue; }
      const p = o.p;
      if (p.type === "leaf" || p.type === "trunk") {
        tctx.globalAlpha = 0.92;
        tctx.fillStyle = p.color;
        tctx.beginPath();
        tctx.arc(sx, sy, p.size * s, 0, Math.PI * 2);
        tctx.fill();
      } else if (p.type === "light" || p.type === "garland") {
        const twinkle = 0.5 + 0.5 * Math.sin(time * p.speed + p.phase);
        const alpha = 0.35 + 0.65 * twinkle;
        tctx.fillStyle = p.color;
        tctx.globalAlpha = alpha * 0.25;          // 外圈光晕
        tctx.beginPath();
        tctx.arc(sx, sy, p.size * s * 2.8, 0, Math.PI * 2);
        tctx.fill();
        tctx.globalAlpha = alpha;                 // 亮核
        tctx.beginPath();
        tctx.arc(sx, sy, p.size * s, 0, Math.PI * 2);
        tctx.fill();
      } else if (p.type === "ball") {
        const r = p.size * s;
        const g = tctx.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.1, sx, sy, r * 1.05);
        g.addColorStop(0, "rgba(255,255,255,.95)");
        g.addColorStop(0.35, p.color);
        g.addColorStop(1, "rgba(0,0,0,.55)");
        tctx.globalAlpha = 1;
        tctx.fillStyle = g;
        tctx.beginPath();
        tctx.arc(sx, sy, r, 0, Math.PI * 2);
        tctx.fill();
        tctx.fillStyle = "#d4af37";               // 挂球的小帽
        tctx.fillRect(sx - 1.2 * s, sy - r - 2.6 * s, 2.4 * s, 2.6 * s);
      }
    }
    tctx.globalAlpha = 1;

    // 树顶星星：脉冲发光 + 慢速自转
    const pulse = 1 + 0.12 * Math.sin(time * 2.2);
    tctx.save();
    tctx.shadowColor = "gold";
    tctx.shadowBlur = 22;
    tctx.fillStyle = "#ffd740";
    drawStarPath(CX, TOP - 14, 13 * pulse, 5.5 * pulse, time * 0.6);
    tctx.fill();
    tctx.restore();

    requestAnimationFrame(treeLoop);
  }
  requestAnimationFrame(treeLoop);

  // ================= 挂上树的礼物/照片（情侣许愿树） =================
  const LS_KEY = "xmasTreeItems_v1";
  const GIFT_BOX_COLORS = ["#e53935", "#1e88e5", "#fdd835", "#ab47bc", "#ff7043", "#26a69a"];
  let hangItems = [];           // {id, kind, theta, yNorm, msg/color | img/ar/caption}
  const itemScreen = new Map(); // id -> 当前帧屏幕位置（点击命中检测用）
  const photoImgs = new Map();  // id -> Image 缓存

  function loadItems() {
    try { hangItems = JSON.parse(localStorage.getItem(LS_KEY) || "[]"); if (!Array.isArray(hangItems)) hangItems = []; hangItems = hangItems.filter(x => x && ["gift","photo"].includes(x.kind) && (x.kind !== "photo" || /^data:image\/(jpeg|png|webp);base64,/.test(x.img))); }
    catch (e) { hangItems = []; }
  }
  function saveItems() {
    window.dispatchEvent(new CustomEvent('tree-change', {detail: structuredClone(hangItems)}));
  }
  window.treeBridge = {
    get: () => structuredClone(hangItems),
    set: (items, {preservePlacement=false}={}) => {
      hangItems = structuredClone(items);
      photoImgs.clear();
      if (!preservePlacement) {
        photoSelection++;
        setPlaceMode(null);
        if (dlgResolve) closeDialog(null);
      }
    },
  };
  function getPhotoImg(it) {
    let im = photoImgs.get(it.id);
    if (!im) { im = new Image(); im.src = it.img; photoImgs.set(it.id, im); }
    return im;
  }

  // 绘制挂在树上的礼物/照片（轻微摇摆，背面变暗）
  function drawHangItem(it, sx, sy, s, z, time) {
    tctx.save();
    tctx.translate(sx, sy);
    tctx.rotate(Math.sin(time * 1.4 + it.theta * 5) * 0.08);
    if (z < -20) tctx.globalAlpha = 0.5;
    tctx.fillStyle = "#d4af37";                 // 挂点小金钩
    tctx.beginPath();
    tctx.arc(0, 0, 1.8 * s, 0, Math.PI * 2);
    tctx.fill();
    tctx.strokeStyle = "rgba(255,255,255,.65)";
    tctx.lineWidth = Math.max(1, s);
    if (it.kind === "gift") {
      const w = 17 * s, h = 14 * s, top = 8 * s;
      tctx.beginPath(); tctx.moveTo(0, 0); tctx.lineTo(0, top); tctx.stroke();  // 吊绳
      tctx.fillStyle = it.color || "#e53935";
      tctx.fillRect(-w / 2, top, w, h);                                        // 盒身
      tctx.fillStyle = "rgba(255,255,255,.3)";
      tctx.fillRect(-w / 2 - 1.5 * s, top, w + 3 * s, 4 * s);                 // 盒盖
      tctx.fillStyle = "rgba(255,255,255,.92)";
      tctx.fillRect(-1.5 * s, top, 3 * s, h);                                 // 竖丝带
      tctx.beginPath();                                                      // 蝴蝶结
      tctx.arc(-2.6 * s, top - 1 * s, 2.2 * s, 0, Math.PI * 2);
      tctx.arc(2.6 * s, top - 1 * s, 2.2 * s, 0, Math.PI * 2);
      tctx.fill();
    } else {
      const pw = 24 * s;
      const ph = Math.max(20 * s, Math.min(44 * s, pw / (it.ar || 1.2)));
      const top = 10 * s;
      tctx.beginPath(); tctx.moveTo(0, 0); tctx.lineTo(0, top); tctx.stroke();
      tctx.fillStyle = "#fdfdfd";                                             // 拍立得白框
      tctx.fillRect(-pw / 2 - 2.5 * s, top, pw + 5 * s, ph + 8 * s);
      const im = getPhotoImg(it);
      if (im.complete && im.naturalWidth) {
        tctx.drawImage(im, -pw / 2, top + 2.5 * s, pw, ph);
      } else {
        tctx.fillStyle = "#37474f";
        tctx.fillRect(-pw / 2, top + 2.5 * s, pw, ph);
      }
    }
    tctx.restore();
  }

  // 把点击坐标换算成树上的悬挂位置（取朝向观者的前半球）
  function placeFromClick(lx, ly) {
    const y = Math.max(TOP + 10, Math.min(GROUND - 6, ly));
    const r = Math.max(24, coneRadius(y) + 7);
    const dx = Math.max(-r, Math.min(r, lx - CX));
    const theta = Math.acos(dx / r) - rot;
    return { theta, yNorm: (y - TOP) / TREE_H };
  }

  // 点击命中检测：找离点击点最近且在命中半径内的挂件
  function hitTestItem(lx, ly) {
    let best = null, bestD = Infinity;
    for (const it of hangItems) {
      const p = itemScreen.get(it.id);
      if (!p) continue;
      const d = Math.hypot(p.sx - lx, p.sy - ly);
      if (d < p.r && d < bestD) { bestD = d; best = it; }
    }
    return best;
  }

  loadItems();
  // ================= 烟花效果 =================
  const fx = document.getElementById("fx");
  const fctx = fx.getContext("2d");
  let W, H;
  function resizeFx() { W = fx.width = innerWidth; H = fx.height = innerHeight; }
  resizeFx();
  addEventListener("resize", resizeFx);

  const rockets = [];  // 上升中的烟花弹
  const sparks = [];   // 爆炸后的粒子

  function launchRocket(tx, ty) {
    rockets.push({
      x: tx + (Math.random() * 80 - 40),
      y: H + 10,
      tx, ty,
      speed: 10 + Math.random() * 4,
      hue: Math.random() * 360,
    });
  }

  function explode(x, y, hue, count) {
    const n = count || 70 + Math.floor(Math.random() * 40);
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.3;
      const v = 1.5 + Math.random() * 4.5;
      sparks.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 1,
        decay: 0.011 + Math.random() * 0.014,
        hue: hue + Math.random() * 50 - 25,
        size: 1.5 + Math.random() * 2,
      });
    }
  }

  function fireworkLoop() {
    // 半透明擦除旧画面 → 形成拖尾
    fctx.globalCompositeOperation = "destination-out";
    fctx.fillStyle = "rgba(0,0,0,0.16)";
    fctx.fillRect(0, 0, W, H);
    fctx.globalCompositeOperation = "lighter";

    // 上升的烟花弹
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      const dx = r.tx - r.x, dy = r.ty - r.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= r.speed) {
        explode(r.tx, r.ty, r.hue);
        rockets.splice(i, 1);
        continue;
      }
      r.x += (dx / dist) * r.speed;
      r.y += (dy / dist) * r.speed;
      fctx.shadowBlur = 12;
      fctx.shadowColor = `hsl(${r.hue}, 100%, 65%)`;
      fctx.fillStyle = fctx.shadowColor;
      fctx.beginPath();
      fctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2);
      fctx.fill();
    }
    fctx.shadowBlur = 0;

    // 爆炸粒子（带重力和阻力）
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx; p.y += p.vy;
      p.vy += 0.045;
      p.vx *= 0.985; p.vy *= 0.985;
      p.life -= p.decay;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      fctx.globalAlpha = p.life;
      fctx.beginPath();
      fctx.arc(p.x, p.y, p.size * p.life + 0.4, 0, Math.PI * 2);
      fctx.fillStyle = `hsl(${p.hue}, 100%, ${55 + p.life * 30}%)`;
      fctx.fill();
    }
    fctx.globalAlpha = 1;

    requestAnimationFrame(fireworkLoop);
  }
  fireworkLoop();

  // 自动烟花：每 2.6~4.6 秒随机来一发
  (function autoShow() {
    setTimeout(() => {
      launchRocket(W * (0.12 + Math.random() * 0.76), H * (0.1 + Math.random() * 0.35));
      autoShow();
    }, 2600 + Math.random() * 2000);
  })();

  // ---------- 全局点击：按模式分流 ----------
  // 兼容触摸：微信等内核在 canvas 等非按钮元素上可能只发 touch 事件不发 click，
  // 因此 touchend 为主、click 兜底，用时间戳去重防止一次点按触发两次。
  let lastTouchAt = 0;

  function tapTargetIsUI(e) {
    // A dialog action can replace its own button before the click bubbles here.
    return e.composedPath().some(node =>
      node instanceof Element && node.matches(".music-btn, .toolbar, #cloudbar, #home, dialog")
    );
  }

  function routeTap(cx, cy) {
    // 首次点击夜空时自动启动音乐（满足浏览器自动播放策略）；若用户已手动暂停则不强行恢复
    if (!musicOn && !musicUserPaused) startMusic();
    const rect = tc.getBoundingClientRect();
    // 显示尺寸可能被缩放，换算回 380×460 逻辑坐标
    const lx = (cx - rect.left) * (TW / rect.width);
    const ly = (cy - rect.top) * (TH / rect.height);
    const inTree = lx >= 0 && lx <= TW && ly >= 0 && ly <= TH;

    // 放置模式：把礼物/照片挂到点击位置
    if (placeMode === "gift" && inTree) { addGiftAt(placeFromClick(lx, ly)); return; }
    if (placeMode === "photo" && inTree && pendingPhoto) { addPhotoAt(placeFromClick(lx, ly)); return; }
    // 管理模式：点击挂件删除
    if (placeMode === "manage" && inTree) {
      const it = hitTestItem(lx, ly);
      if (it) removeItem(it);
      return;
    }
    // 普通模式：点挂件查看；点空白处放烟花
    if (inTree) {
      const it = hitTestItem(lx, ly);
      if (it) {
        if (it.kind === "gift") openGift(it);
        else openLightbox(it);
        return;
      }
    }
    launchRocket(cx, cy);
  }

  addEventListener("touchend", (e) => {
    if (tapTargetIsUI(e)) return;
    if (e.touches.length > 0) return;              // 多指或滚动中，不处理
    lastTouchAt = Date.now();
    const t = e.changedTouches[0];
    try {
      routeTap(t.clientX, t.clientY);
    } catch (err) {
      showToast("出错了：" + err.message);
    }
    e.preventDefault();                            // 阻止合成 click，避免重复处理
  }, { passive: false });

  addEventListener("click", (e) => {
    if (tapTargetIsUI(e)) return;
    if (Date.now() - lastTouchAt < 800) return;   // 触摸已处理过，跳过合成 click
    try {
      routeTap(e.clientX, e.clientY);
    } catch (err) {
      showToast("出错了：" + err.message);
    }
  });

  // ---------- 屏幕错误提示（诊断用） ----------
  let toastTimer = null;
  function showToast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.style.display = "none"; }, 2600);
  }

  // ================= 对话框 / 工具栏 / 灯箱 =================
  const overlay = document.getElementById("overlay");
  const dlgTitle = document.getElementById("dlgTitle");
  const dlgMsg = document.getElementById("dlgMsg");
  const dlgInput = document.getElementById("dlgInput");
  const dlgOk = document.getElementById("dlgOk");
  const dlgCancel = document.getElementById("dlgCancel");
  const dlgGiftImage = document.getElementById("dlgGiftImage");
  const giftAttachment = document.getElementById("giftAttachment");
  const giftPhotoInput = document.getElementById("giftPhotoInput");
  const giftPhotoPick = document.getElementById("giftPhotoPick");
  const giftPhotoRemove = document.getElementById("giftPhotoRemove");
  const giftPhotoPreview = document.getElementById("giftPhotoPreview");
  const giftPhotoStatus = document.getElementById("giftPhotoStatus");
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightboxImg");
  const lightboxCaption = document.getElementById("lightboxCaption");
  const btnGift = document.getElementById("btnGift");
  const btnPhoto = document.getElementById("btnPhoto");
  const btnManage = document.getElementById("btnManage");
  const fileInput = document.getElementById("fileInput");
  const placeHint = document.getElementById("placeHint");
  const treeFeedback = placeHint.parentElement;

  let placeMode = null;        // null | "gift" | "photo" | "manage"
  let pendingPhoto = null;     // 已选择、待挂到树上的照片 {dataUrl, ar}
  let photoSelection = 0;
  let dlgResolve = null;
  let giftPhoto = null;
  let giftPhotoSelection = 0;

  function photoCount() {
    return hangItems.filter(item => item.kind === "photo" || item.img).length;
  }

  function updateGiftPhoto(photo) {
    giftPhoto = photo;
    giftPhotoPreview.hidden = !photo;
    giftPhotoRemove.hidden = !photo;
    giftPhotoPick.textContent = photo ? "更换照片" : "附加照片";
    if (photo) giftPhotoPreview.src = photo.dataUrl;
    else giftPhotoPreview.removeAttribute("src");
  }

  // 礼物编辑返回祝福和附图，普通输入返回文本，取消返回 null 或 false。
  function showDialog({ title, msg = "", input = null, placeholder = "", okText = "确定", cancelText = "取消", hideCancel = false, danger = false, attachPhoto = false, image = null }) {
    if (dlgResolve) closeDialog(null);
    dlgTitle.textContent = title;
    dlgMsg.textContent = msg;
    dlgMsg.style.display = msg ? "block" : "none";
    dlgInput.style.display = input !== null ? "block" : "none";
    if (input !== null) { dlgInput.value = input; dlgInput.placeholder = placeholder; }
    giftAttachment.hidden = !attachPhoto;
    giftPhotoPick.disabled = attachPhoto && photoCount() >= 10;
    giftPhotoRemove.disabled = false;
    giftPhotoStatus.textContent = giftPhotoPick.disabled ? "已达到每棵树 10 张照片的上限" : "";
    dlgGiftImage.hidden = !image;
    if (image) dlgGiftImage.src = image;
    dlgOk.textContent = okText;
    dlgOk.className = danger ? "modal-danger" : "modal-primary";
    dlgCancel.textContent = cancelText;
    dlgCancel.style.display = hideCancel ? "none" : "inline-block";
    overlay.classList.add("show");
    overlay.showModal();
    if (input !== null) dlgInput.focus();
    return new Promise((resolve) => { dlgResolve = resolve; });
  }
  function closeDialog(v) {
    giftPhotoSelection++;
    giftPhotoInput.value = "";
    updateGiftPhoto(null);
    dlgOk.disabled = false;
    dlgGiftImage.removeAttribute("src");
    overlay.classList.remove("show");
    if (overlay.open) overlay.close();
    if (dlgResolve) { dlgResolve(v); dlgResolve = null; }
  }
  function confirmDialog() {
    if (dlgOk.disabled) return;
    const text = dlgInput.value.trim();
    if (!giftAttachment.hidden) {
      if (text.length > 2000) {
        giftPhotoStatus.textContent = "祝福最多 2000 字，请缩短后再挂上去。";
        return;
      }
      if (giftPhoto && photoCount() >= 10) {
        giftPhotoStatus.textContent = "已达到每棵树 10 张照片的上限，请先移除此附图。";
        return;
      }
      closeDialog({text, photo: giftPhoto});
    } else closeDialog(dlgInput.style.display === "none" ? true : text);
  }
  dlgOk.addEventListener("click", confirmDialog);
  dlgCancel.addEventListener("click", () => closeDialog(dlgInput.style.display === "none" ? false : null));
  overlay.addEventListener("cancel", (e) => { e.preventDefault(); closeDialog(null); });
  overlay.addEventListener("click", (e) => {
    if (e.target !== overlay) return;
    const rect = overlay.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) closeDialog(null);
  });
  dlgInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); confirmDialog(); }
  });
  giftPhotoPick.onclick = () => giftPhotoInput.click();
  giftPhotoRemove.onclick = () => {
    updateGiftPhoto(null);
    giftPhotoStatus.textContent = "";
  };
  giftPhotoInput.onchange = async () => {
    const file = giftPhotoInput.files[0];
    giftPhotoInput.value = "";
    if (!file || !overlay.open || giftAttachment.hidden) return;
    const selection = ++giftPhotoSelection;
    giftPhotoPick.disabled = giftPhotoRemove.disabled = dlgOk.disabled = true;
    giftPhotoStatus.textContent = "正在准备照片…";
    try {
      const photo = await window.xmasSecurity.compressPhoto(file);
      if (selection !== giftPhotoSelection) return;
      updateGiftPhoto(photo);
      giftPhotoStatus.textContent = "";
    } catch (error) {
      if (selection === giftPhotoSelection) giftPhotoStatus.textContent = error.message;
    } finally {
      if (selection === giftPhotoSelection) giftPhotoPick.disabled = giftPhotoRemove.disabled = dlgOk.disabled = false;
    }
  };

  // ---------- 工具栏：放置/管理模式 ----------
  function setPlaceMode(m) {
    placeMode = m;
    btnGift.classList.toggle("active", m === "gift");
    btnPhoto.classList.toggle("active", m === "photo");
    btnManage.classList.toggle("active", m === "manage");
    tc.style.cursor = m === "gift" || m === "photo" ? "crosshair" : m === "manage" ? "pointer" : "default";
    treeFeedback.classList.toggle("placing", Boolean(m));
    placeHint.textContent =
      m === "gift" ? "点树上想挂礼物的位置" :
      m === "photo" ? "点树上想挂照片的位置" :
      m === "manage" ? "点选要删除的挂件，再确认删除" : "";
    if (m !== "photo") pendingPhoto = null;
  }
  btnGift.addEventListener("click", () => {photoSelection++;setPlaceMode(placeMode === "gift" ? null : "gift");});
  btnManage.addEventListener("click", () => {photoSelection++;setPlaceMode(placeMode === "manage" ? null : "manage");});
  btnPhoto.addEventListener("click", () => {
    if (placeMode === "photo") setPlaceMode(null);
    else fileInput.click();
  });
  fileInput.addEventListener("change", async () => {
    const f = fileInput.files[0];
    fileInput.value = "";
    if (!f) return;
    const selection=++photoSelection;
    try {
      pendingPhoto = null;
      setPlaceMode(null);
      showToast("正在准备照片…");
      const photo=await window.xmasSecurity.compressPhoto(f);
      if (selection!==photoSelection) return;
      pendingPhoto=photo;
      setPlaceMode("photo");
    } catch (error) {
      if(selection===photoSelection)showToast(error.message);
    }
  });
  // ---------- 添加 / 删除 / 查看 ----------
  async function addGiftAt(pos) {
    if (!window.xmasSecurity?.canEdit()) return;
    if (hangItems.length >= 200) { showToast("最多保存 200 个挂件"); return; }
    // Choosing a spot ends placement. Cancelling the dialog returns to browsing.
    setPlaceMode(null);
    const gift = await showDialog({
      title: "🎁 这份礼物想说什么？",
      input: "",
      placeholder: "比如：愿每个圣诞都有你 ❤️",
      okText: "挂上去",
      attachPhoto: true,
    });
    if (!gift || !window.xmasSecurity.canEdit()) return;
    hangItems.push({
      id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      kind: "gift",
      theta: pos.theta, yNorm: pos.yNorm,
      msg: gift.text || "圣诞快乐！",
      color: GIFT_BOX_COLORS[(Math.random() * GIFT_BOX_COLORS.length) | 0],
      ...(gift.photo ? {img: gift.photo.dataUrl, ar: gift.photo.ar} : {}),
    });
    saveItems();
  }

  async function addPhotoAt(pos) {
    if (photoCount() >= 10) { showToast("每棵树最多 10 张照片，含礼物附图"); return; }
    if (!window.xmasSecurity?.canEdit()) return;
    const photo=pendingPhoto;
    const cap = await showDialog({
      title: "📷 给照片写句说明",
      input: "",
      placeholder: "比如：2024 年冬天的我们（可留空）",
      okText: "挂上去",
      cancelText: "跳过",
    });
    if ((cap || "").length > 2000) {showToast("照片说明最多 2000 字");return;}
    if (!photo || photo!==pendingPhoto || !window.xmasSecurity.canEdit()) return;
    if (photoCount() >= 10 || hangItems.length >= 200) { showToast("照片或挂件数量已达上限"); return; }
    hangItems.push({
      id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      kind: "photo",
      theta: pos.theta, yNorm: pos.yNorm,
      img: photo.dataUrl, ar: photo.ar,
      caption: cap === null ? "" : cap,
    });
    saveItems();
    pendingPhoto = null;
    setPlaceMode(null);
  }

  async function removeItem(it) {
    if (!window.xmasSecurity?.canEdit()) return;
    const ok = await showDialog({
      title: it.kind === "gift" ? "删除这个礼物吗？" : "删除这张照片吗？",
      okText: "删除", cancelText: "保留", danger: true,
    });
    if (!ok) return;
    hangItems = hangItems.filter((x) => x.id !== it.id);
    photoImgs.delete(it.id);
    saveItems();
  }

  function openGift(it) {
    const image = /^data:image\/jpeg;base64,/.test(it.img || "") ? it.img : null;
    showDialog({ title: "🎁 一份小惊喜", msg: it.msg || "圣诞快乐！", image, okText: "关闭 ❤️", hideCancel: true });
    const rect = tc.getBoundingClientRect();
    explode(rect.left + rect.width / 2, rect.top + rect.height * 0.35, Math.random() * 360, 46);
  }

  function openLightbox(it) {
    lightboxImg.src = it.img;
    lightboxCaption.textContent = it.caption || "";
    lightboxCaption.hidden = !it.caption;
    if (!lightbox.open) lightbox.showModal();
  }
  document.getElementById("lightboxClose").onclick = () => lightbox.close();
  lightbox.addEventListener("click", (e) => { if (e.target === lightbox) lightbox.close(); });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") setPlaceMode(null);
  });

  // ================= 背景音乐：Web Audio 圣诞八音盒（平安夜 + We Wish You a Merry Christmas） =================
  const NOTE_FREQ = {
    F2: 87.31, G2: 98.00, A2: 110.00, B2: 123.47,
    C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99,
  };

  // 每项: [旋律音名|null, 拍数, 和弦音名数组(可选), 速度秒/拍(可选)]
  const SONG_STEPS = [
    // --- 《We Wish You a Merry Christmas》 ---
    ["G4", 1, null, 0.38],
    ["C5", 1, ["C3", "G3", "E4"], 0.38], ["C5", 0.5, null, 0.38], ["D5", 0.5, null, 0.38], ["C5", 0.5, null, 0.38], ["B4", 0.5, null, 0.38],
    ["A4", 1, ["F2", "C3", "A3"], 0.38], ["A4", 1, ["C4", "F4"], 0.38], ["A4", 1, null, 0.38],
    ["D5", 1, ["G2", "D3", "B3"], 0.38], ["D5", 0.5, null, 0.38], ["E5", 0.5, null, 0.38], ["D5", 0.5, null, 0.38], ["C5", 0.5, null, 0.38],
    ["B4", 1, ["E3", "B3", "G4"], 0.38], ["G4", 1, ["G3", "D4"], 0.38], ["G4", 1, null, 0.38],
    ["E5", 1, ["A2", "E3", "C4"], 0.38], ["E5", 0.5, null, 0.38], ["F5", 0.5, null, 0.38], ["E5", 0.5, null, 0.38], ["D5", 0.5, null, 0.38],
    ["C5", 1, ["F2", "C3", "A3"], 0.38], ["A4", 1, ["C4", "F4"], 0.38], ["G4", 0.5, null, 0.38], ["G4", 0.5, null, 0.38],
    ["A4", 1, ["D3", "A3", "F4"], 0.38], ["D5", 1, ["G2", "D3", "B3"], 0.38], ["B4", 1, ["F4"], 0.38],
    ["C5", 2, ["C3", "G3", "E4"], 0.38], ["G4", 1, null, 0.38],

    ["C5", 1, ["C3", "G3", "E4"], 0.38], ["C5", 1, null, 0.38], ["C5", 1, null, 0.38],
    ["B4", 2, ["G2", "D3", "B3"], 0.38], ["B4", 1, null, 0.38],
    ["C5", 1, ["D3", "A3", "F4"], 0.38], ["B4", 1, null, 0.38], ["A4", 1, null, 0.38],
    ["G4", 2, ["G2", "D3", "B3"], 0.38], ["D5", 1, null, 0.38],
    ["E5", 1, ["C3", "G3", "E4"], 0.38], ["D5", 1, null, 0.38], ["C5", 1, null, 0.38],
    ["G5", 1, ["G2", "D3", "B3"], 0.38], ["G4", 1, null, 0.38], ["G4", 0.5, null, 0.38], ["G4", 0.5, null, 0.38],
    ["A4", 1, ["F2", "C3", "A3"], 0.38], ["D5", 1, ["G2", "D3", "F3", "B3"], 0.38], ["B4", 1, null, 0.38],
    ["C5", 3, ["C3", "G3", "C4", "E4"], 0.38],
    [null, 1.5, null, 0.42],

    // --- 《Silent Night · 平安夜》 ---
    ["G4", 1.5, ["C3", "G3", "C4", "E4"], 0.46], ["A4", 0.5, null, 0.46], ["G4", 1, null, 0.46],
    ["E4", 3, ["C3", "G3", "C4"], 0.46],
    ["G4", 1.5, ["C3", "G3", "C4", "E4"], 0.46], ["A4", 0.5, null, 0.46], ["G4", 1, null, 0.46],
    ["E4", 3, ["C3", "G3", "C4"], 0.46],
    ["D5", 2, ["G2", "D3", "G3", "B3"], 0.46], ["D5", 1, null, 0.46],
    ["B4", 3, ["G2", "D3", "F3", "G3"], 0.46],
    ["C5", 2, ["C3", "G3", "C4", "E4"], 0.46], ["C5", 1, null, 0.46],
    ["G4", 3, ["C3", "G3", "E4"], 0.46],
    ["A4", 2, ["F2", "C3", "F3", "A3"], 0.46], ["A4", 1, null, 0.46],
    ["C5", 1.5, ["F2", "C3", "A3"], 0.46], ["B4", 0.5, null, 0.46], ["A4", 1, null, 0.46],
    ["G4", 1.5, ["C3", "G3", "C4", "E4"], 0.46], ["A4", 0.5, null, 0.46], ["G4", 1, null, 0.46],
    ["E4", 3, ["C3", "G3", "C4"], 0.46],
    ["A4", 2, ["F2", "C3", "F3", "A3"], 0.46], ["A4", 1, null, 0.46],
    ["C5", 1.5, ["F2", "C3", "A3"], 0.46], ["B4", 0.5, null, 0.46], ["A4", 1, null, 0.46],
    ["G4", 1.5, ["C3", "G3", "C4", "E4"], 0.46], ["A4", 0.5, null, 0.46], ["G4", 1, null, 0.46],
    ["E4", 3, ["C3", "G3", "C4"], 0.46],
    ["D5", 2, ["G2", "D3", "G3", "B3"], 0.46], ["D5", 1, null, 0.46],
    ["F5", 1.5, ["G2", "D3", "F3", "B3"], 0.46], ["D5", 0.5, null, 0.46], ["B4", 1, null, 0.46],
    ["C5", 3, ["C3", "G3", "C4", "E4"], 0.46],
    ["E5", 3, ["C3", "G3", "C4"], 0.46],
    ["C5", 1, ["C3", "G3", "E4"], 0.46], ["G4", 1, null, 0.46], ["E4", 1, null, 0.46],
    ["G4", 1.5, ["G2", "D3", "F3", "B3"], 0.46], ["F4", 0.5, null, 0.46], ["D4", 1, null, 0.46],
    ["C4", 4, ["C3", "G3", "C4", "E4"], 0.46],
    [null, 2, null, 0.46],
  ];

  let audioCtx = null, masterGain = null, musicOn = false, musicUserPaused = false;
  let activeMusicSession = null, musicStep = 0;

  function ensureAudio() {
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const compressor = audioCtx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.ratio.value = 3;
        compressor.connect(audioCtx.destination);

        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.45;
        masterGain.connect(compressor);

        // 柔和低通回声，营造温暖的雪夜八音盒空间感
        const delay = audioCtx.createDelay(1);
        delay.delayTime.value = 0.34;
        const echoFilter = audioCtx.createBiquadFilter();
        echoFilter.type = "lowpass";
        echoFilter.frequency.value = 2200;
        const fb = audioCtx.createGain();
        fb.gain.value = 0.28;
        const wet = audioCtx.createGain();
        wet.gain.value = 0.30;

        masterGain.connect(delay);
        delay.connect(echoFilter);
        echoFilter.connect(fb);
        fb.connect(delay);
        echoFilter.connect(wet);
        wet.connect(compressor);
      }
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      return true;
    } catch (e) {
      // 某些 WebView（如微信内核）不支持 Web Audio：静默降级，不影响其它交互
      console.warn("AudioContext unavailable:", e);
      audioCtx = null;
      return false;
    }
  }

  function trackOsc(session, osc, stopAt) {
    session.nodes.add(osc);
    osc.onended = () => {
      session.nodes.delete(osc);
      try { osc.disconnect(); } catch {}
    };
    osc.stop(stopAt);
  }

  // 主旋律：清澈温暖的八音盒 / 钢片琴音色（基音 + 柔和高次泛音）
  function playBell(session, freq, when, dur) {
    const decay = Math.max(0.45, dur * 1.35);
    const partials = [
      { mult: 1, gain: 0.42, tail: decay },
      { mult: 2, gain: 0.14, tail: decay * 0.65 },
      { mult: 3, gain: 0.04, tail: Math.min(0.32, decay * 0.35) },
    ];
    for (const p of partials) {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq * p.mult, when);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(p.gain, when + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, when + p.tail);
      osc.connect(g);
      g.connect(session.bus);
      osc.start(when);
      trackOsc(session, osc, when + p.tail + 0.04);
    }
  }

  // 伴奏：竖琴分解和弦（低通滤波三角波，轻柔托底）
  function playChord(session, notes, when, dur) {
    const tail = Math.max(0.8, dur * 1.6);
    notes.forEach((name, idx) => {
      const freq = NOTE_FREQ[name];
      if (!freq) return;
      const start = when + idx * 0.045;
      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const g = audioCtx.createGain();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, start);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(idx === 0 ? 600 : 1350, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.085, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + tail);
      osc.connect(filter);
      filter.connect(g);
      g.connect(session.bus);
      osc.start(start);
      trackOsc(session, osc, start + tail + 0.04);
    });
  }

  // 短前瞻调度器：每次只排程未来 0.28 秒内的音符，暂停时可立即截断且绝不重叠
  function tickMusic(session) {
    if (activeMusicSession !== session || !musicOn || !audioCtx) return;
    const horizon = audioCtx.currentTime + 0.28;
    while (session.nextTime < horizon) {
      const [note, beats, chord, beatSec] = SONG_STEPS[musicStep];
      const dur = beats * beatSec;
      if (note && NOTE_FREQ[note]) playBell(session, NOTE_FREQ[note], session.nextTime, dur);
      if (chord) playChord(session, chord, session.nextTime, dur);
      session.nextTime += dur;
      musicStep = (musicStep + 1) % SONG_STEPS.length;
    }
    session.timer = setTimeout(() => tickMusic(session), 80);
  }

  function teardownSession(session) {
    if (!session) return;
    clearTimeout(session.timer);
    session.timer = null;
    if (audioCtx) {
      const now = audioCtx.currentTime;
      session.bus.gain.cancelScheduledValues(now);
      session.bus.gain.setValueAtTime(Math.max(0.0001, session.bus.gain.value), now);
      session.bus.gain.linearRampToValueAtTime(0.0001, now + 0.08);
    }
    setTimeout(() => {
      for (const osc of session.nodes) {
        try { osc.stop(); } catch {}
        try { osc.disconnect(); } catch {}
      }
      session.nodes.clear();
      try { session.bus.disconnect(); } catch {}
    }, 110);
  }

  const musicBtn = document.getElementById("musicBtn");

  function startMusic() {
    if (musicOn) return;
    if (!ensureAudio()) return;   // 音频不可用时静默跳过，不抛异常
    if (activeMusicSession) teardownSession(activeMusicSession);
    musicOn = true;
    musicBtn.textContent = "⏸ 暂停音乐";
    // 浏览器恢复音频是异步的：等上下文真正 running 后再排程，避免挂起状态下空排程导致无声
    const begin = () => {
      if (!musicOn || activeMusicSession) return;
      const bus = audioCtx.createGain();
      const now = audioCtx.currentTime;
      bus.gain.setValueAtTime(0.0001, now);
      bus.gain.linearRampToValueAtTime(1, now + 0.12);
      bus.connect(masterGain);
      const session = { bus, nodes: new Set(), timer: null, nextTime: now + 0.06 };
      activeMusicSession = session;
      tickMusic(session);
    };
    if (audioCtx.state === "running") begin();
    else audioCtx.resume().then(begin, () => {});
  }

  function stopMusic() {
    if (!musicOn) return;
    musicOn = false;
    const session = activeMusicSession;
    activeMusicSession = null;
    teardownSession(session);
    musicBtn.textContent = "🎵 播放音乐";
  }

  musicBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (musicOn) {
      musicUserPaused = true;
      stopMusic();
    } else {
      musicUserPaused = false;
      startMusic();
    }
  });

  // ================= 进入页面自动播放 =================
  // 浏览器禁止无交互自动播放声音：进入后先直接尝试（回访/桌面浏览器可能放行）；
  // 被拦截时，在首次任意点击或按键处自动开始。用户手动暂停后不再自动恢复。
  // 音频上下文恢复是异步的：若首次尝试未真正出声，后续交互会继续重试，直到声音建立。
  function tryAutoStart() {
    if (musicOn || musicUserPaused) return;
    if (!ensureAudio()) return;
    if (audioCtx.state === "running") startMusic();
  }
  setTimeout(tryAutoStart, 500);
  const stopFirstInteractionRetry = () => {
    removeEventListener("pointerdown", startOnFirstInteraction);
    removeEventListener("pointerup", startOnFirstInteraction);
    removeEventListener("keydown", startOnFirstInteraction);
  };
  function startOnFirstInteraction(e) {
    if (musicBtn.contains(e.target)) return;   // 不抢占音乐按钮自身的点击
    if (musicUserPaused) { stopFirstInteractionRetry(); return; }
    if (!musicOn) startMusic();
    else if (audioCtx && audioCtx.state !== "running") ensureAudio();   // 上次恢复被拦截，重试
    if (activeMusicSession) stopFirstInteractionRetry();
  }
  addEventListener("pointerdown", startOnFirstInteraction);
  addEventListener("pointerup", startOnFirstInteraction);
  addEventListener("keydown", startOnFirstInteraction);
