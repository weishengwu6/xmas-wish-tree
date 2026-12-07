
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
    // 预留祝福语实际高度 + 上边距 + 安全边距，保证树和文字都完整显示
    const availH = Math.max(200, innerHeight - greetH - marginH - 30);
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
    new ResizeObserver(fitTree).observe(document.querySelector(".greeting"));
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
    set: items => { hangItems = structuredClone(items); photoImgs.clear(); setPlaceMode(null); },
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
    return e.target.closest(".music-btn, .toolbar, .overlay, .lightbox");
  }

  function routeTap(cx, cy) {
    if (!musicOn) startMusic();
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
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightboxImg");
  const lightboxCaption = document.getElementById("lightboxCaption");
  const btnGift = document.getElementById("btnGift");
  const btnPhoto = document.getElementById("btnPhoto");
  const btnManage = document.getElementById("btnManage");
  const fileInput = document.getElementById("fileInput");
  const placeHint = document.getElementById("placeHint");

  let placeMode = null;        // null | "gift" | "photo" | "manage"
  let pendingPhoto = null;     // 已选择、待挂到树上的照片 {dataUrl, ar}
  let dlgResolve = null;

  // 通用对话框：输入模式返回文本（取消为 null）；确认/展示模式返回 true/false
  function showDialog({ title, msg = "", input = null, placeholder = "", okText = "确定", cancelText = "取消", hideCancel = false, selectAll = false }) {
    dlgTitle.textContent = title;
    dlgMsg.textContent = msg;
    dlgMsg.style.display = msg ? "block" : "none";
    dlgInput.style.display = input !== null ? "block" : "none";
    if (input !== null) { dlgInput.value = input; dlgInput.placeholder = placeholder; }
    dlgOk.textContent = okText;
    dlgCancel.textContent = cancelText;
    dlgCancel.style.display = hideCancel ? "none" : "inline-block";
    overlay.classList.add("show");
    if (input !== null) setTimeout(() => {
      dlgInput.focus();
      if (selectAll) {   // 导出场景：文本框加大并自动全选，方便长按/直接复制
        dlgInput.style.height = "40vh";
        dlgInput.setSelectionRange(0, dlgInput.value.length);
      } else {
        dlgInput.style.height = "";
      }
    }, 60);
    return new Promise((resolve) => { dlgResolve = resolve; });
  }
  function closeDialog(v) {
    overlay.classList.remove("show");
    if (dlgResolve) { dlgResolve(v); dlgResolve = null; }
  }
  dlgOk.addEventListener("click", () => closeDialog(dlgInput.style.display === "none" ? true : dlgInput.value.trim()));
  dlgCancel.addEventListener("click", () => closeDialog(dlgInput.style.display === "none" ? false : null));
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closeDialog(null); });
  dlgInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); closeDialog(dlgInput.value.trim()); }
  });

  // ---------- 工具栏：放置/管理模式 ----------
  function setPlaceMode(m) {
    placeMode = m;
    btnGift.classList.toggle("active", m === "gift");
    btnPhoto.classList.toggle("active", m === "photo");
    btnManage.classList.toggle("active", m === "manage");
    tc.style.cursor = m === "gift" || m === "photo" ? "crosshair" : m === "manage" ? "pointer" : "default";
    placeHint.style.display = m ? "block" : "none";
    placeHint.textContent =
      m === "gift" ? "🎁 点击树上的位置挂上礼物（再点按钮取消）" :
      m === "photo" ? "📷 点击树上的位置挂上照片（再点按钮取消）" :
      m === "manage" ? "🗑 点击树上的礼物或照片即可删除" : "";
    if (m !== "photo") pendingPhoto = null;
  }
  btnGift.addEventListener("click", () => setPlaceMode(placeMode === "gift" ? null : "gift"));
  btnManage.addEventListener("click", () => setPlaceMode(placeMode === "manage" ? null : "manage"));
  btnPhoto.addEventListener("click", () => {
    if (placeMode === "photo") setPlaceMode(null);
    else fileInput.click();
  });
  fileInput.addEventListener("change", () => {
    const f = fileInput.files[0];
    fileInput.value = "";
    if (!f) return;
    compressImage(f, (dataUrl, w, h) => {
      pendingPhoto = { dataUrl, ar: w / h };
      setPlaceMode("photo");
    });
  });

  // 图片压缩到最长边 480px 存 JPEG，节省 localStorage 空间
  function compressImage(file, cb) {
    window.xmasSecurity.compressPhoto(file).then(p => cb(p.dataUrl, p.ar, 1)).catch(e => alert(e.message));
  }
  // ---------- 添加 / 删除 / 查看 ----------
  async function addGiftAt(pos) {
    if (!window.xmasSecurity?.canEdit()) return;
    const msg = await showDialog({
      title: "🎁 这份礼物想说什么？",
      input: "",
      placeholder: "比如：愿每个圣诞都有你 ❤️",
      okText: "挂上去",
    });
    if (msg === null) return;
    if (msg.length > 2000 || hangItems.length >= 200) { alert("文字或挂件数量过多"); return; }                    // 取消放置
    hangItems.push({
      id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      kind: "gift",
      theta: pos.theta, yNorm: pos.yNorm,
      msg: msg || "圣诞快乐！",
      color: GIFT_BOX_COLORS[(Math.random() * GIFT_BOX_COLORS.length) | 0],
    });
    saveItems();
    setPlaceMode(null);
  }

  async function addPhotoAt(pos) {
    if (hangItems.filter(x => x.kind === "photo").length >= 10) { alert("每棵树最多 10 张照片"); return; }
    if (!window.xmasSecurity?.canEdit()) return;
    const cap = await showDialog({
      title: "📷 给照片写句说明",
      input: "",
      placeholder: "比如：2024 年冬天的我们（可留空）",
      okText: "挂上去",
      cancelText: "跳过",
    });
    if ((cap || "").length > 2000 || !pendingPhoto) return;
    hangItems.push({
      id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      kind: "photo",
      theta: pos.theta, yNorm: pos.yNorm,
      img: pendingPhoto.dataUrl, ar: pendingPhoto.ar,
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
      okText: "删除", cancelText: "保留",
    });
    if (!ok) return;
    hangItems = hangItems.filter((x) => x.id !== it.id);
    photoImgs.delete(it.id);
    saveItems();
  }

  function openGift(it) {
    showDialog({ title: "🎁 一份小惊喜", msg: it.msg || "圣诞快乐！", okText: "关闭 ❤️", hideCancel: true });
    const rect = tc.getBoundingClientRect();
    explode(rect.left + rect.width / 2, rect.top + rect.height * 0.35, Math.random() * 360, 46);
  }

  function openLightbox(it) {
    lightboxImg.src = it.img;
    lightboxCaption.textContent = it.caption || "";
    lightbox.classList.add("show");
  }
  lightbox.addEventListener("click", () => lightbox.classList.remove("show"));
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { setPlaceMode(null); lightbox.classList.remove("show"); }
  });

  // ================= 导出 / 导入（跨设备分享整棵树） =================
  // 导出：把 JSON 复制到剪贴板；导入：优先直接读剪贴板。
  // 数据始终只在双方设备间传递，不经过任何服务器。
  const btnExport = document.getElementById("btnExport");
  const btnImport = document.getElementById("btnImport");
  const importInput = document.getElementById("importInput");

  function buildPayload() {
    return JSON.stringify({
      app: "xmas-wish-tree",
      version: 1,
      exportedAt: new Date().toISOString(),
      items: hangItems,
    });
  }

  // 复制到剪贴板：优先 Clipboard API，失败回退 execCommand
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  btnExport.addEventListener("click", async () => {
    if (!hangItems.length) {
      showDialog({ title: "树上还没有礼物和照片", okText: "知道了", hideCancel: true });
      return;
    }
    if (!await showDialog({title:"导出未加密的旧版数据？",msg:"文件包含可直接阅读的照片和文字。建议使用下方「加密备份」。仅为兼容旧版继续提供此功能。",okText:"仍然明文导出"})) return;
    const json = buildPayload();
    // 先尝试静默复制，再把 JSON 全文展示出来供长按全选复制：
    // 微信内置浏览器拦截程序化剪贴板，长按复制是最稳的通道。
    let autoCopied = false;
    try { autoCopied = await copyText(json); } catch (e) { autoCopied = false; }
    showDialog({
      title: autoCopied ? "📤 导出（已尝试自动复制）" : "📤 导出",
      msg: `${hangItems.length} 个挂件（礼物 + 照片）。\n\n` +
        (autoCopied
          ? "已尝试复制到剪贴板，可直接去微信粘贴。\n如果微信里粘贴不出内容，请【长按下方文本框 → 全选 → 复制】：\n\n"
          : "请【长按下方文本框 → 全选 → 复制】，然后去微信粘贴发给 TA：\n\n"),
      input: json, okText: "关闭", hideCancel: true, selectAll: true,
    });
  });

  // 导入：先尝试直接读剪贴板（需要浏览器授权，HTTPS 下可用）
  btnImport.addEventListener("click", async () => {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch (e) {
      text = "";   // 读剪贴板失败/无权限 → 走粘贴导入
    }
    if (text && text.trim()) {
      // 剪贴板里有内容：确认是树数据就直接导入
      let looksLikeTree = false;
      try {
        const data = JSON.parse(text);
        const items = Array.isArray(data) ? data : data.items;
        looksLikeTree = Array.isArray(items) && items.length > 0 &&
          items.every((x) => x && (x.kind === "gift" || x.kind === "photo"));
      } catch (e) { /* 不是 JSON，走粘贴导入 */ }
      if (looksLikeTree) { await applyImportText(text); return; }
    }
    // 剪贴板为空或不是树数据 → 手动粘贴/选文件
    openPasteImport();
  });

  // 移动端：粘贴文本导入
  async function openPasteImport() {
    const v = await showDialog({
      title: "📥 粘贴导入",
      msg: "把对方发来的树文件内容长按全选复制，粘贴到这里，再点「粘贴导入」。\n（也可以点「选择文件」从手机文件里导入）",
      input: "",
      placeholder: "在这里粘贴 JSON 内容",
      okText: "粘贴导入",
      cancelText: "选择文件",
    });
    if (v === null) { importInput.click(); return; }   // 取消 → 转文件选择
    if (!v) return;
    await applyImportText(v);
  }

  importInput.addEventListener("change", () => {
    const f = importInput.files[0];
    importInput.value = "";
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => applyImportText(reader.result);
    reader.onerror = () => showDialog({ title: "❌ 导入失败", msg: "文件读不出来，换个方式试试。", okText: "知道了", hideCancel: true });
    if (f.size > 4*1024*1024) { alert("文件过大"); return; }
    reader.readAsText(f);
  });

  // 解析并导入文本（文件/粘贴共用）
  async function applyImportText(text) {
    if (!window.xmasSecurity?.canEdit()) return;
    if (text.length > 4*1024*1024) { alert("文件过大"); return; }
    let data;
    try { data = JSON.parse(text); }
    catch (e) {
      showDialog({ title: "❌ 导入失败", msg: "内容格式不正确，请确认粘贴/选择的是导出的树文件。", okText: "知道了", hideCancel: true });
      return;
    }
    let items = Array.isArray(data) ? data : data.items;
    try {
      items = await Promise.all(items.map(async x => {
        if (x.kind !== "photo") return x;
        if (typeof x.img !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(x.img)) throw Error("只允许内嵌照片");
        const blob = await (await fetch(x.img)).blob();
        const photo = await window.xmasSecurity.compressPhoto(blob);
        return {...x,img:photo.dataUrl,ar:photo.ar};
      }));
      items = window.xmasSecurity.validateItems(items);
    } catch(e) { alert("导入失败：" + e.message); return; }
    if (!Array.isArray(items) || !items.every((x) => x && (x.kind === "gift" || x.kind === "photo"))) {
      showDialog({ title: "❌ 导入失败", msg: "没有找到有效的挂件数据。", okText: "知道了", hideCancel: true });
      return;
    }
    const ok = await showDialog({
      title: "📥 导入这棵树？",
      msg: `文件包含 ${items.length} 个挂件。\n\n导入会【替换】当前树上的 ${hangItems.length} 个挂件，确定继续吗？`,
      okText: "替换导入", cancelText: "取消",
    });
    if (!ok) return;
    // 给冲突的 id 重新编号，避免两边 id 重复
    for (const it of items) {
      if (hangItems.some((x) => x.id === it.id)) {
        it.id = it.kind[0] + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      }
    }
    hangItems = items;
    photoImgs.clear();
    saveItems();
    setPlaceMode(null);
    showDialog({ title: "✅ 导入成功", msg: `树上现在有 ${hangItems.length} 个挂件，快去看看吧！`, okText: "去看看", hideCancel: true });
  }



  // ================= 背景音乐：Web Audio 合成《Jingle Bells》，无需音频文件 =================
  const FREQ = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0 };
  const BEAT = 0.36;  // 每拍秒数

  // [音名, 节拍数] —— 副歌旋律
  const MELODY = [
    ["E4",1],["E4",1],["E4",2],
    ["E4",1],["E4",1],["E4",2],
    ["E4",1],["G4",1],["C4",1.5],["D4",0.5],["E4",4],
    ["F4",1],["F4",1],["F4",1],["F4",1],
    ["F4",1],["E4",1],["E4",1],["E4",1],
    ["E4",1],["D4",1],["D4",1],["E4",1],
    ["D4",1],["G4",3],
    ["E4",1],["E4",1],["E4",2],
    ["E4",1],["E4",1],["E4",2],
    ["E4",1],["G4",1],["C4",1.5],["D4",0.5],["E4",4],
    ["F4",1],["F4",1],["F4",1],["F4",1],
    ["F4",1],["E4",1],["E4",1],["E4",1],
    ["G4",1],["G4",1],["F4",1],["D4",1],
    ["C4",4],
  ];

  let audioCtx = null, masterGain = null, musicOn = false, musicTimer = null;

  function ensureAudio() {
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.4;
        masterGain.connect(audioCtx.destination);
        // 回声效果，增加空间感
        const delay = audioCtx.createDelay(1);
        delay.delayTime.value = 0.28;
        const fb = audioCtx.createGain();
        fb.gain.value = 0.3;
        masterGain.connect(delay);
        delay.connect(fb);
        fb.connect(delay);
        delay.connect(audioCtx.destination);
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

  function playNote(freq, when, dur) {
    const osc = audioCtx.createOscillator();   // 主音：三角波，铃声质感
    const g = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.55, when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g); g.connect(masterGain);
    osc.start(when); osc.stop(when + dur + 0.05);

    const sub = audioCtx.createOscillator();   // 低八度衬底，增加厚度
    const sg = audioCtx.createGain();
    sub.type = "sine";
    sub.frequency.value = freq / 2;
    sg.gain.setValueAtTime(0.0001, when);
    sg.gain.exponentialRampToValueAtTime(0.18, when + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    sub.connect(sg); sg.connect(masterGain);
    sub.start(when); sub.stop(when + dur + 0.05);
  }

  function scheduleLoop() {
    let t = audioCtx.currentTime + 0.15;
    for (const [name, beats] of MELODY) {
      playNote(FREQ[name], t, beats * BEAT * 0.9);
      t += beats * BEAT;
    }
    musicTimer = setTimeout(scheduleLoop, (t - audioCtx.currentTime) * 1000);
  }

  const musicBtn = document.getElementById("musicBtn");

  function startMusic() {
    if (musicOn) return;
    if (!ensureAudio()) return;   // 音频不可用时静默跳过，不抛异常
    musicOn = true;
    masterGain.gain.cancelScheduledValues(audioCtx.currentTime);
    masterGain.gain.linearRampToValueAtTime(0.4, audioCtx.currentTime + 0.3);
    musicBtn.textContent = "⏸ 暂停音乐";
    scheduleLoop();
  }

  function stopMusic() {
    if (!musicOn || !audioCtx) return;
    musicOn = false;
    clearTimeout(musicTimer);
    masterGain.gain.cancelScheduledValues(audioCtx.currentTime);
    masterGain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 0.2);
    musicBtn.textContent = "🎵 播放音乐";
  }

  musicBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    musicOn ? stopMusic() : startMusic();
  });
