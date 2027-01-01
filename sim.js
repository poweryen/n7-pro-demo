(() => {
  'use strict';

  // ==================== SHARED LIVE VEHICLE & SYSTEM STATE ====================
  const S = {
    gear: 'P',          // P, R, N, D
    speed: 0,           // 0..160 km/h
    throttle: 0,        // 0..1
    braking: false,
    ready: false,
    steerDeg: 0,        // -450..450 deg
    turn: '0',          // '0', 'L', 'R'
    blinkOn: true,
    soc: 82,
    odo: 42034,
    tripA: 42.6,
    kmPerPct: 3.0,
    charging: false,
    doorOpen: false,
    doorLocked: true,
    lightMode: 3,       // 0=關, 1=小燈, 2=近燈, 3=自動
    rearFog: false,     // 後霧燈
    driveMode: 2,       // 0=ECO, 1=Normal, 2=Sport（預設 Sport）
    accMode: 1,         // 0=關, 1=ACC, 2=CC, 3=LIM
    lkaOn: true,
    adasWarn: 0,        // PR #34: 0=正常, 1=高溫暫停(黃), 2=前方碰撞預警(紅), 3=AEB緊急煞車(紅閃)

    // Cluster settings (Default: AroundView ON + Aegis Alert ON; Aegis OFF in P, Auto-ON in D!)
    clusterMode: 'map_around', // fullmap, map_around, split, racing, around_full
    aroundMorphFrom: null,     // PR #34: 1.25s Cubic Ease-Out zoom morph
    aroundMorphTo: null,
    aroundMorphStart: 0,
    sentryOn: false,
    sentryStyle: 'E',       // PR #34: E=鋼鐵人 Mark 85, A=HAL-9000, B, C, D
    gazeX: 0,               // -1..1 live gaze tracking (Iron Man / HAL-9000)
    gazeY: 0,
    gazeHover: false,
    carStyle: 2,            // 2=俯視5座, 3=立體車尾
    stripRearOn: false,
    stripAheadOn: false,
    aegisRunning: false,    // P 檔模擬未開啟，入 D 檔自動開啟
    aegisAlert: true,       // 默認開啟神盾警示狀態
    aegisDist: 240,

    // Center Console settings
    centerTheme: 'A',       // A, B, C, D, OEM
    prevCenterTheme: 'A',   // Restored when exhaust sound is turned off
    prevClusterMode: 'map_around',
    styleBTab: 2,           // 0=胎壓, 1=能耗, 2=系統
    gt6Status: '正常',       // PR #34 Style A 5th right-side pill
    surroundOpen: false,
    surroundCam: 'front',   // front, rear, left, right
    surroundGuides: true,
    parkGuideOn: false,     // PR #34 Stage 1A 互動停車導引
    parkTarget: null,       // { x, y } on bird's-eye canvas
    surroundCountdown: 0,
    surroundTimer: null,

    // HVAC & Media
    tempL: 22.0,
    tempR: 22.0,
    fan: 3,
    ac: true,
    auto: false,
    recirc: true,
    sync: true,
    defFront: false,
    defRear: false,
    volume: 18,
    playing: true,
    trackIdx: 0,
    trackProg: 0.62,

    // Audio & Optimization
    engineCabin: false,
    engineAvas: false,
    supercarIdx: 0,
    lockSoundOn: true,
    lockNightMode: false,
    xiaonaDisabled: true,      // -20% CPU, +600MB RAM
    projDisabled: true,        // -10% CPU
    lockSoundAppOff: true,     // -2% CPU, +18MB RAM, delay 0.17s
    extraRamFreed: 0,

    // READY Dual-Screen Light Wave (exact port of ReadyShow.kt + ReadyWave!)
    readyShowOn: true,
    readySound: 'R1',       // R1 光能展開, R2 清亮雙音, R3 低沉脈衝, OFF 靜音
    readyAnimStart: 0,      // performance.now() timestamp when playing, 0 = idle
    readyLeftPark: false,   // tracks if car left P since entering READY (so returning to P resets READY)

    // UI state
    activePanelCat: 'cam',
    openWindows: [],
    activeWindowIdx: -1,
    welcomeAnimIdx: 0,
    t: 0,
    roadOffset: 0,
  };

  const LIGHT_NAMES = ['頭燈關', '小燈', '近燈', '自動頭燈'];
  const DRIVE_NAMES = ['ECO', 'Normal', 'Sport'];
  const DRIVE_COLORS = ['#10b981', '#38bdf8', '#ef4444'];
  const ACC_NAMES = ['定速關', 'ACC 100', 'CC 100', 'LIM 100'];
  const WELCOME_ANIMS = [
    { id: 'B5', name: 'B5 中軸雙翼展開', sound: 'T8' },
    { id: 'C1', name: 'C1 星艦能量匯聚', sound: 'T8+' },
    { id: 'C2', name: 'C2 全景天幕拉開', sound: 'T8-Air' },
    { id: 'C5', name: 'C5 座艙心跳甦醒', sound: 'S2' },
  ];
  const TRACKS = [
    { title: '稻香', artist: '周杰倫 · 魔杰座', app: 'Apple Music', dur: '3:43' },
    { title: 'Blinding Lights', artist: 'The Weeknd · After Hours', app: 'Spotify', dur: '3:20' },
    { title: '說好不哭', artist: '周杰倫 & 五月天阿信', app: 'Apple Music', dur: '3:42' },
    { title: '夜に駆ける', artist: 'YOASOBI · THE BOOK', app: 'YouTube Music', dur: '4:21' },
  ];
  const APPS = [
    { id: 'maps', icon: '🗺', label: 'Maps Car', color: '#38bdf8', desc: '獨立互動式 Google Maps 車載導航，與 12.3" 儀表地圖互不衝突。' },
    { id: 'naviking', icon: '🧭', label: '導航王 TM', color: '#34d399', desc: '視窗模式開啟導航王，自動記憶尺寸與螢幕位置。' },
    { id: 'music', icon: '🎵', label: 'Apple Music', color: '#fb7185', desc: '支援方向盤左右鍵直接短按切歌，長按保留原廠功能。' },
    { id: 'yt', icon: '▶', label: 'YouTube', color: '#ef4444', desc: '免 Root 浮動視窗播放，並與自製底列及頂列無縫並存。' },
    { id: 'netflix', icon: 'N', label: 'Netflix', color: '#dc2626', desc: '可調浮動劇院視窗（離開 10 分鐘自動關閉節省資源）。' },
    { id: 'aegis', icon: '🛡', label: '神盾測速', color: '#fbbf24', desc: '入 D 檔自動背景啟動並隱藏小圈圈，測速資訊直達 12.3" 儀表。' },
  ];

  // ==================== PRELOAD REAL CAR & CAMERA ASSETS ====================
  const IMG = {};
  const assetFiles = {
    carTop: 'assets/cluster_n7_car_top_cutout.png',
    carRear: 'assets/cluster_n7_car_rear_cutout.png',
    around3d: 'assets/around_real_3d.png',
    simFront: 'assets/sim_front.jpg',
    simRear: 'assets/sim_rear.jpg',
    simNarrow: 'assets/sim_narrow.jpg',
    simBvm: 'assets/sim_bvm.jpg',
    ironHead: 'assets/sentry_ironman_head.png',
    ironTorso: 'assets/sentry_ironman_torso.jpg',
  };
  Object.entries(assetFiles).forEach(([k, src]) => {
    const im = new Image();
    im.src = src;
    IMG[k] = im;
  });

  // ==================== TOAST HELPER ====================
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('simToast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  // ==================== LIVE CPU / RAM CALCULATION ====================
  function computeCpuRam() {
    let cpu = 50;
    let ramFree = 2.98; // GB out of 6.0 GB
    if (S.xiaonaDisabled) { cpu -= 20; ramFree += 0.60; }
    if (S.projDisabled) { cpu -= 10; }
    if (S.lockSoundAppOff) { cpu -= 2; ramFree += 0.02; }
    if (S.surroundOpen) cpu += 6;
    if (S.clusterMode === 'around_full') cpu += 3;
    ramFree = Math.min(4.6, ramFree + S.extraRamFreed);
    return { cpu: Math.max(12, Math.round(cpu)), ramFree: ramFree.toFixed(2) };
  }

  function updateSystemStrip() {
    const { cpu, ramFree } = computeCpuRam();
    const ramUsedPct = Math.round(((6.0 - Number(ramFree)) / 6.0) * 100);
    document.getElementById('sysCpuRam').innerHTML =
      `CPU <strong>${cpu}%</strong> · 記憶體 <strong>${ramUsedPct}%</strong>`;
    const offList = [];
    if (S.xiaonaDisabled) offList.push('小納');
    if (S.projDisabled) offList.push('投影');
    if (S.lockSoundAppOff) offList.push('LockSound');
    document.getElementById('sysSavedTag').textContent =
      offList.length ? `已減負：${offList.join('/')}` : '未啟用減負';
  }

  function updateBottomBar() {
    document.getElementById('bbAc').classList.toggle('on', S.ac);
    const tl = document.getElementById('bbTl');
    const tr = document.getElementById('bbTr');
    tl.textContent = `${S.tempL.toFixed(1)}°`;
    tr.textContent = `${S.tempR.toFixed(1)}°`;
    tl.classList.toggle('active', S.ac && S.fan > 0);
    tr.classList.toggle('active', S.ac && S.fan > 0);
    const fanBtn = document.getElementById('bbFan');
    fanBtn.classList.toggle('on', S.fan > 0);
    fanBtn.title = `風量 ${S.fan}（點擊切換）`;
    document.getElementById('bbDf').classList.toggle('on', S.defFront);
    document.getElementById('bbDr').classList.toggle('on', S.defRear);
    document.getElementById('bbVol').title = `純媒體音量 ${S.volume} / 36（點擊調整）`;
  }

  // ==================== GEAR, SURROUND 1:1 COCKPIT & R->D 5S LOGIC ====================
  function setGear(nextGear) {
    const prev = S.gear;
    if (prev === nextGear) return;
    S.gear = nextGear;
    document.querySelectorAll('#gearRow .gear-btn').forEach(b => {
      b.classList.toggle('on', b.dataset.gear === nextGear);
    });
    document.querySelectorAll('#mobileGearRow .mg-btn').forEach(b => {
      b.classList.toggle('on', b.dataset.mgear === nextGear);
    });
    if (nextGear === 'R' && window.innerWidth <= 1080 && document.body.classList.contains('mview-drive')) {
      setMobileView('center');
    }

    if (nextGear === 'P') {
      S.speed = 0;
      S.aegisRunning = false; // P 檔模擬神盾未開啟
      document.getElementById('speedSlider').value = 0;
      document.getElementById('speedLabel').textContent = '0 km/h';
      closeSurround(true);
      // Returning to P after driving ends the current READY session (exact ReadyRules.kt!)
      if (S.ready && S.readyLeftPark) {
        S.ready = false;
        S.readyLeftPark = false;
      }
      if (S.sentryOn) toast('進入 P 檔：雙螢幕點亮哨兵戒備（樣式 ' + S.sentryStyle + '）');
      else toast('排入 P 檔：儀表顯示「神盾 未開啟」（切入 D 檔自動啟動）');
    } else if (nextGear === 'R') {
      S.speed = Math.min(S.speed, 18);
      if (prev === 'P' && !S.ready) {
        S.readyLeftPark = true;
        triggerReadyEffect('P → R 換檔起動');
      } else if (S.ready) {
        S.readyLeftPark = true;
      }
      openSurround('rear', 0);
      toast('打入 R 檔：中控開啟 1:1 環景座艙' + (prev === 'P' ? ' ＋ 同步觸發 READY 特效' : ''));
    } else if (nextGear === 'D') {
      const fromPark = (prev === 'P');
      S.aegisRunning = true; // 入 D 檔自動開啟神盾
      S.aegisDist = 240;
      if (fromPark && !S.ready) {
        S.readyLeftPark = true;
        triggerReadyEffect('P → D 換檔起動');
      } else {
        S.ready = true;
        S.readyLeftPark = true;
      }
      if (prev === 'R' && S.surroundOpen) {
        openSurround('front', 5);
        toast('R → D 檔續顯：切前鏡頭 5 秒 ＋ 神盾自動開啟');
      } else if (!fromPark) {
        toast('入 D 檔：神盾測速已自動背景啟動（隱藏小圈圈）');
      }
    } else if (nextGear === 'N') {
      if (prev === 'P' && !S.ready) {
        S.readyLeftPark = true;
        triggerReadyEffect('P → N 換檔起動');
      } else if (S.ready) {
        S.readyLeftPark = true;
      }
      if (prev === 'R' && S.surroundOpen) {
        toast('排入 N 檔：保留環景畫面待命');
      }
    }
    syncCenterSentry();
    renderCenterTheme();
  }

  function openSurround(cam = 'front', countdownSec = 0) {
    S.surroundOpen = true;
    S.surroundCam = cam;
    clearInterval(S.surroundTimer);
    S.surroundCountdown = countdownSec;
    document.getElementById('surroundOverlay').classList.add('show');
    document.getElementById('btnSurroundTop').classList.add('active');
    syncSurroundButtons();

    if (countdownSec > 0) {
      updateSurroundCountdown();
      S.surroundTimer = setInterval(() => {
        S.surroundCountdown -= 1;
        if (S.surroundCountdown <= 0) {
          closeSurround(true);
          toast('D 檔前鏡續顯結束，自動收起環景座艙');
        } else {
          updateSurroundCountdown();
        }
      }, 1000);
    } else {
      document.getElementById('surrCountdown').textContent = '';
    }
  }

  function closeSurround(silent = false) {
    S.surroundOpen = false;
    S.surroundCountdown = 0;
    clearInterval(S.surroundTimer);
    document.getElementById('surroundOverlay').classList.remove('show');
    document.getElementById('btnSurroundTop').classList.remove('active');
    if (!silent) toast('已關閉 1:1 環景浮動座艙');
  }

  function updateSurroundCountdown() {
    const el = document.getElementById('surrCountdown');
    el.textContent = S.surroundCountdown > 0 ? `D 檔前鏡續顯 ${S.surroundCountdown}s` : '';
  }

  function syncSurroundButtons() {
    const names = { front: '前鏡頭', rear: '後鏡頭（鏡像）', left: '左側視', right: '右側視' };
    document.getElementById('surrModeTag').textContent = `· ${names[S.surroundCam]}`;
    document.querySelectorAll('.surr-cam-btn[data-scam]').forEach(b => {
      b.classList.toggle('on', b.dataset.scam === S.surroundCam);
    });
    const gBtn = document.getElementById('btnSurrGuides');
    gBtn.textContent = `動態導引線：${S.surroundGuides ? '開' : '關'}`;
    gBtn.classList.toggle('on', S.surroundGuides);
    const pBtn = document.getElementById('btnSurrPark');
    if (pBtn) {
      pBtn.textContent = S.parkGuideOn ? '🅿 停車導引：開啟' : '🅿 互動停車導引';
      pBtn.classList.toggle('on', S.parkGuideOn);
    }
  }

  // ==================== 1:1 SURROUND COCKPIT LIVE CANVASES (v0.28.58!) ====================
  function drawSurroundCanvases() {
    if (!S.surroundOpen) return;

    document.getElementById('surrTelemetry').textContent = `${S.gear} 檔 · ${Math.round(S.speed)} km/h`;
    document.getElementById('surrAngleTxt').textContent = `方向盤 ${S.steerDeg > 0 ? '+' : ''}${S.steerDeg}°`;

    // 1. Upper 1:1 Camera View with Perspective Ackermann Dynamic Trajectory
    const tc = document.getElementById('surrTopCanvas');
    const tctx = tc.getContext('2d');
    const W = tc.width, H = tc.height;
    tctx.clearRect(0, 0, W, H);
    tctx.fillStyle = '#0e1726';
    tctx.fillRect(0, 0, W, H);

    // Draw realistic camera background
    const camImg = S.surroundCam === 'rear' ? IMG.simRear :
                   S.surroundCam === 'front' ? IMG.simFront :
                   (S.surroundCam === 'left' || S.surroundCam === 'right') ? IMG.simBvm : IMG.simFront;
    if (camImg && camImg.complete && camImg.naturalWidth > 0) {
      tctx.save();
      if (S.surroundCam === 'right') {
        tctx.translate(W, 0);
        tctx.scale(-1, 1);
      }
      tctx.drawImage(camImg, 0, 0, W, H);
      tctx.restore();
      tctx.fillStyle = 'rgba(5,11,22,0.22)';
      tctx.fillRect(0, 0, W, H);
    }

    // Perspective 0.5m / 1m / 2m static lines + Cyan steering-reactive Ackermann curve (front/rear)
    if (S.surroundGuides && (S.surroundCam === 'front' || S.surroundCam === 'rear')) {
      const bend = (S.steerDeg / 450) * 110 * (S.surroundCam === 'rear' ? -1 : 1);
      const levels = [
        { y: H * 0.48, w: 68, col: '#4ade80', lbl: '2m' },
        { y: H * 0.66, w: 100, col: '#facc15', lbl: '1m' },
        { y: H * 0.85, w: 132, col: '#ef4444', lbl: '0.5m' },
      ];
      tctx.lineWidth = 2.2;
      levels.forEach(lv => {
        tctx.strokeStyle = lv.col;
        tctx.beginPath();
        tctx.moveTo(W / 2 - lv.w, lv.y);
        tctx.lineTo(W / 2 + lv.w, lv.y);
        tctx.stroke();
        tctx.fillStyle = lv.col;
        tctx.font = 'bold 10px sans-serif';
        tctx.fillText(lv.lbl, W / 2 + lv.w + 5, lv.y + 3);
      });

      // Cyan Ackermann curved wheel paths + cross rungs
      tctx.strokeStyle = '#38bdf8';
      tctx.lineWidth = 3.2;
      [-1, 1].forEach(side => {
        const bx = W / 2 + side * 124;
        const tx = W / 2 + side * 56 + bend;
        const cx = W / 2 + side * 95 + bend * 0.35;
        tctx.beginPath();
        tctx.moveTo(bx, H - 4);
        tctx.quadraticCurveTo(cx, H * 0.66, tx, H * 0.44);
        tctx.stroke();
      });
      // Steering cross-rungs along curve
      tctx.lineWidth = 1.6;
      [0.35, 0.72].forEach(u => {
        const y = (H - 4) * (1 - u) + (H * 0.44) * u;
        const xShift = bend * u * u;
        const halfW = 124 * (1 - u) + 56 * u;
        tctx.beginPath();
        tctx.moveTo(W / 2 - halfW + xShift, y);
        tctx.lineTo(W / 2 + halfW + xShift, y);
        tctx.stroke();
      });
    }

    // Corner camera badge
    const badgeLabel = S.surroundCam === 'front' ? '前鏡頭 · 透視動態導引' :
                       S.surroundCam === 'rear' ? '後鏡頭（鏡像）· 透視導引' :
                       S.surroundCam === 'left' ? '左側獨立視角（v4 零混幀）' : '右側獨立視角（v4 零混幀）';
    tctx.fillStyle = 'rgba(5,11,22,0.82)';
    roundRectPath(tctx, 8, 8, 178, 22, 6);
    tctx.fill();
    tctx.fillStyle = '#7dd3fc';
    tctx.font = 'bold 11px sans-serif';
    tctx.fillText(badgeLabel, 15, 22.5);

    // 2. Lower-Left 536x800 Pure-Flat 6x9m 1:1 Bird's-Eye Canvas
    const bc = document.getElementById('surrBirdCanvas');
    const bctx = bc.getContext('2d');
    const BW = bc.width, BH = bc.height;
    bctx.fillStyle = '#141c28';
    bctx.fillRect(0, 0, BW, BH);

    // Pure-flat parking bay white lines (6.03m x 9.00m scale: 1m ≈ 30px)
    bctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    bctx.lineWidth = 2;
    const laneOffset = (S.roadOffset * 1.4) % 40;
    bctx.beginPath();
    bctx.moveTo(32, 0); bctx.lineTo(32, BH);
    bctx.moveTo(BW - 32, 0); bctx.lineTo(BW - 32, BH);
    bctx.stroke();
    // Double yellow line on outer left
    bctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    bctx.lineWidth = 1.6;
    bctx.beginPath();
    bctx.moveTo(10, 0); bctx.lineTo(10, BH);
    bctx.moveTo(15, 0); bctx.lineTo(15, BH);
    bctx.stroke();
    // Subtle asphalt movement ticks
    bctx.strokeStyle = 'rgba(148,163,184,0.18)';
    for (let y = laneOffset; y < BH; y += 40) {
      bctx.beginPath(); bctx.moveTo(BW / 2, y); bctx.lineTo(BW / 2, y + 14); bctx.stroke();
    }

    // 1:1 Car dimensions (4.695 x 1.895 m inside 6.03 x 9.00 m -> ~64px x 141px)
    const carW = 64, carH = 140;
    const carX = (BW - carW) / 2, carY = (BH - carH) / 2;

    // 0.5m / 1m / 2m symmetric front & rear clearance guides + Cyan Ackermann trajectory
    if (S.surroundGuides) {
      const isRear = S.surroundCam === 'rear' || S.gear === 'R';
      const dir = isRear ? 1 : -1;
      const baseY = isRear ? carY + carH : carY;
      const bend = (S.steerDeg / 450) * 52;
      const dists = [
        { px: 15, col: '#ef4444' },
        { px: 30, col: '#facc15' },
        { px: 58, col: '#4ade80' },
      ];
      bctx.lineWidth = 1.6;
      dists.forEach(d => {
        const y = baseY + dir * d.px;
        bctx.strokeStyle = d.col;
        bctx.beginPath();
        bctx.moveTo(carX - 2, y);
        bctx.lineTo(carX + carW + 2, y);
        bctx.stroke();
      });

      bctx.strokeStyle = '#38bdf8';
      bctx.lineWidth = 2.6;
      [-1, 1].forEach(side => {
        const sx = BW / 2 + side * (carW / 2 - 4);
        bctx.beginPath();
        bctx.moveTo(sx, baseY);
        bctx.quadraticCurveTo(sx + bend * 0.35, baseY + dir * 32, sx + bend, baseY + dir * 62);
        bctx.stroke();
      });
    }

    // Soft fitted underbody shadow (0.35m rounded cutout style) + Real 1:1 n7 Top Cutout
    bctx.fillStyle = 'rgba(0,0,0,0.58)';
    roundRectPath(bctx, carX - 3, carY - 3, carW + 6, carH + 6, 16);
    bctx.fill();
    if (IMG.carTop && IMG.carTop.complete) {
      bctx.drawImage(IMG.carTop, carX, carY, carW, carH);
    }

    // Bird's-eye badge ("鳥瞰 · 6×9m 1:1")
    bctx.fillStyle = 'rgba(5,11,22,0.86)';
    roundRectPath(bctx, 6, 6, 102, 19, 5);
    bctx.fill();
    bctx.fillStyle = '#6ee7b7';
    bctx.font = 'bold 10px sans-serif';
    bctx.fillText('鳥瞰 · 6×9m 1:1', 12, 19);

    // PR #34 Stage 1A Interactive Parking Guide overlay on bird's-eye canvas
    if (S.parkGuideOn) {
      const tgt = S.parkTarget || { x: BW * 0.25, y: BH * 0.72 };
      const bx = Math.max(8, Math.min(BW - 62, tgt.x - 27));
      const by = Math.max(30, Math.min(BH - 98, tgt.y - 36));
      bctx.save();
      bctx.fillStyle = 'rgba(16,185,129,0.22)';
      bctx.strokeStyle = '#34d399';
      bctx.lineWidth = 2;
      bctx.setLineDash([5, 3]);
      roundRectPath(bctx, bx, by, 54, 72, 7);
      bctx.fill();
      bctx.stroke();
      // Planned reverse path from rear axle to target bay
      bctx.strokeStyle = '#38bdf8';
      bctx.lineWidth = 2.6;
      bctx.setLineDash([6, 4]);
      bctx.beginPath();
      bctx.moveTo(BW / 2, carY + carH - 18);
      bctx.quadraticCurveTo(BW / 2, by + 36, bx + 27, by + 36);
      bctx.stroke();
      bctx.setLineDash([]);
      bctx.fillStyle = '#6ee7b7';
      bctx.font = 'bold 11px sans-serif';
      bctx.textAlign = 'center';
      bctx.fillText('P 目標', bx + 27, by + 40);
      // Bottom guidance banner
      const dirHint = (bx + 27) < BW / 2 ? '向左打到底倒車' : '向右打到底倒車';
      bctx.fillStyle = 'rgba(6,78,59,0.92)';
      roundRectPath(bctx, 6, BH - 26, BW - 12, 20, 5);
      bctx.fill();
      bctx.fillStyle = '#a7f3d0';
      bctx.font = 'bold 9.5px sans-serif';
      bctx.fillText(`階段1A · ${dirHint}`, BW / 2, BH - 12.5);
      bctx.restore();
    }
  }

  // ==================== 12.3" DIGITAL INSTRUMENT CLUSTER (60 FPS CANVAS) ====================
  const cCanvas = document.getElementById('clusterCanvas');
  const ctx = cCanvas.getContext('2d');

  function roundRectPath(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawAnimatedMap(c, x, y, w, h) {
    c.save();
    c.beginPath(); c.rect(x, y, w, h); c.clip();

    // Authentic Google Maps Dark Automotive Navigation Palette
    c.fillStyle = '#1b222c';
    c.fillRect(x, y, w, h);

    // Subtle 3D horizon sky-mist fade at very top
    const topFog = c.createLinearGradient(0, y, 0, y + 66);
    topFog.addColorStop(0, '#0f1620');
    topFog.addColorStop(1, 'rgba(27,34,44,0)');

    const scroll = (S.roadOffset * 2.4) % 120;
    const cx = x + w * 0.50;
    const steerBend = (S.steerDeg / 450) * 115;

    // 1. Water & Green Parks (Google Maps Dark tones: #152b44 water, #1c382c parks)
    c.fillStyle = '#152b44';
    c.beginPath();
    c.moveTo(x + w * 0.66, y);
    c.quadraticCurveTo(x + w * 0.72, y + h * 0.45, x + w * 0.84, y + h);
    c.lineTo(x + w, y + h);
    c.lineTo(x + w, y);
    c.closePath();
    c.fill();

    // Parks (秋紅谷 & 森林公園)
    c.fillStyle = '#1b382c';
    roundRectPath(c, x + w * 0.21, y + 36 + scroll * 0.35, 165, 92, 16); c.fill();
    roundRectPath(c, x + w * 0.58, y + 175 + scroll * 0.35, 150, 96, 18); c.fill();
    roundRectPath(c, x + w * 0.16, y + 250 + scroll * 0.35, 128, 86, 14); c.fill();

    // 2. Subtle 3D City Building Footprints (#242e3d)
    c.fillStyle = '#242e3d';
    const blocks = [
      [0.34, 48, 42, 28], [0.39, 96, 54, 34], [0.60, 42, 48, 30], [0.66, 98, 44, 32],
      [0.30, 188, 52, 36], [0.37, 245, 46, 28], [0.56, 290, 62, 38], [0.65, 340, 50, 34],
      [0.26, 355, 58, 32], [0.71, 210, 42, 44], [0.43, 156, 38, 26], [0.53, 118, 44, 24],
    ];
    blocks.forEach(([rx, by, bw, bh]) => {
      const py = ((by + scroll * 0.85) % (h + 70)) - 35;
      roundRectPath(c, x + w * rx, y + py, bw, bh, 4);
      c.fill();
    });

    // 3. Perspective Local Streets (#2d3848) & Major Arterial Roads (#3c4b61 with dark casing)
    c.lineCap = 'round';
    c.lineJoin = 'round';

    // Minor streets
    c.strokeStyle = '#2c3747';
    c.lineWidth = 4;
    for (let gy = -120 + scroll; gy < h + 120; gy += 64) {
      c.beginPath();
      c.moveTo(x, y + gy);
      c.lineTo(x + w, y + gy + 24);
      c.stroke();
    }
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      c.beginPath();
      c.moveTo(cx + i * 92 + steerBend * 0.2, y);
      c.lineTo(cx + i * 155, y + h);
      c.stroke();
    }

    // Major Arterial Roads (台灣大道三段 / 市政路 / 環中路) with dark outline casing
    const arteries = [
      [[x + 120, y + 124 + scroll * 0.5], [x + w - 80, y + 146 + scroll * 0.5]],
      [[x + 90, y + 298 + scroll * 0.65], [x + w - 60, y + 276 + scroll * 0.65]],
      [[cx - 210, y], [cx - 270, y + h]],
      [[cx + 225, y], [cx + 285, y + h]],
    ];
    arteries.forEach(([p1, p2]) => {
      c.strokeStyle = '#151c26'; c.lineWidth = 14;
      c.beginPath(); c.moveTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); c.stroke();
      c.strokeStyle = '#3b4a5e'; c.lineWidth = 10;
      c.stroke();
    });

    // Elevated Expressway (台 74 / 國道 1 amber-gold highway with dark casing)
    c.strokeStyle = '#161b24'; c.lineWidth = 17;
    c.beginPath();
    c.moveTo(x + w * 0.14, y + h);
    c.quadraticCurveTo(x + w * 0.34, y + h * 0.42, x + w * 0.88, y + 28);
    c.stroke();
    c.strokeStyle = '#a07938'; c.lineWidth = 11.5;
    c.stroke();

    // 4. Active Google Maps Navigation Route (Dark Blue Casing -> Bright Google Blue + Green Traffic + Turn Arrow!)
    const r0x = cx, r0y = y + h + 10;
    const r1x = cx, r1y = y + h * 0.56;
    const r2x = cx + 68 + steerBend * 0.55, r2y = y + h * 0.36;
    const r3x = cx + 235 + steerBend * 1.1, r3y = y - 10;

    // Outer Google Maps route border
    c.strokeStyle = '#174ea6'; c.lineWidth = 24;
    c.beginPath(); c.moveTo(r0x, r0y); c.lineTo(r1x, r1y);
    c.quadraticCurveTo(cx, y + h * 0.42, r2x, r2y); c.lineTo(r3x, r3y); c.stroke();

    // Inner bright Google Maps navigation blue (#4285f4 / #4da3ff)
    c.strokeStyle = '#4285f4'; c.lineWidth = 16;
    c.stroke();

    // Live Google Maps traffic overlay streak (emerald green = smooth, amber = mild)
    c.strokeStyle = '#18b86b'; c.lineWidth = 7;
    c.beginPath(); c.moveTo(r0x, y + h * 0.78); c.lineTo(r1x, y + h * 0.57); c.stroke();
    c.strokeStyle = '#fbbc04'; c.lineWidth = 7;
    c.beginPath(); c.moveTo(r2x, r2y); c.lineTo(r2x + 65 + steerBend * 0.2, r2y - 46); c.stroke();

    // Iconic Google Maps white painted turn-arrow right on the upcoming curve!
    c.save();
    c.strokeStyle = '#ffffff'; c.fillStyle = '#ffffff'; c.lineWidth = 4.5;
    c.beginPath();
    c.moveTo(cx, y + h * 0.54);
    c.quadraticCurveTo(cx, y + h * 0.45, cx + 32 + steerBend * 0.22, y + h * 0.41);
    c.stroke();
    c.beginPath();
    const ax = cx + 38 + steerBend * 0.25, ay = y + h * 0.405;
    c.moveTo(ax, ay); c.lineTo(ax - 13, ay - 7); c.lineTo(ax - 10, ay + 8); c.closePath(); c.fill();
    c.restore();

    // 5. Authentic Taiwan Highway Shields, Road Name Pills & Google Maps POI Pins
    // Green Freeway 1 shield (國道 1)
    const s1x = cx + 96 + steerBend * 0.5, s1y = y + h * 0.26;
    c.fillStyle = '#137333'; roundRectPath(c, s1x, s1y, 58, 22, 6); c.fill();
    c.strokeStyle = '#a8dab5'; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 12px sans-serif'; c.textAlign = 'center';
    c.fillText('國道 1', s1x + 29, s1y + 15);

    // Red-shield Expressway (台 74)
    const s2x = x + w * 0.72, s2y = y + 66;
    c.fillStyle = '#b91c1c'; roundRectPath(c, s2x, s2y, 48, 21, 5); c.fill();
    c.strokeStyle = '#fca5a5'; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 11.5px sans-serif';
    c.fillText('台 74', s2x + 24, s2y + 14.5);

    // Road Name Labels with dark Google Maps halo
    const drawMapLabel = (txt, lx, ly, col = '#cbd5e1') => {
      c.font = 'bold 12px "PingFang TC", sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 3.5; c.strokeStyle = '#151c26';
      c.strokeText(txt, lx, ly);
      c.fillStyle = col;
      c.fillText(txt, lx, ly);
    };
    drawMapLabel('台灣大道三段', x + w * 0.36, y + 122 + scroll * 0.5, '#e2e8f0');
    drawMapLabel('市政路', x + w * 0.67, y + 276 + scroll * 0.65, '#e2e8f0');
    drawMapLabel('秋紅谷生態公園', x + w * 0.28, y + 84 + scroll * 0.35, '#81c995');

    // Google Maps POI Pin (臺中國家歌劇院)
    const px = x + w * 0.63, py = y + 206 + scroll * 0.35;
    c.fillStyle = '#1a73e8'; c.beginPath(); c.arc(px, py, 9, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 1.8; c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 9px sans-serif'; c.textAlign = 'center'; c.fillText('★', px, py + 3);
    drawMapLabel('國家歌劇院', px + 46, py + 4, '#93c5fd');

    // 6. Iconic Google Maps Navigation Puck (white circle + bright Google Blue directional arrow)
    const ex = cx, ey = y + h * 0.68;
    c.fillStyle = 'rgba(66,133,244,0.22)';
    c.beginPath(); c.arc(ex, ey, 32, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(ex, ey, 19, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(15,23,42,0.45)'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#1a73e8';
    c.beginPath();
    c.moveTo(ex, ey - 12);
    c.lineTo(ex + 10, ey + 9);
    c.lineTo(ex, ey + 4);
    c.lineTo(ex - 10, ey + 9);
    c.closePath();
    c.fill();

    // Horizon mist overlay
    c.fillStyle = topFog;
    c.fillRect(x, y, w, 66);

    c.restore();
  }

  function drawPersistentCar(c, cx, cy, h) {
    const img = S.carStyle === 3 ? IMG.carRear : IMG.carTop;
    const w = S.carStyle === 3 ? h * 0.88 : h * 0.50;
    // Headlight cones
    if (S.lightMode >= 2 && S.carStyle === 2) {
      const grad = c.createLinearGradient(cx, cy - h / 2, cx, cy - h / 2 - 42);
      grad.addColorStop(0, 'rgba(224,242,254,0.48)');
      grad.addColorStop(1, 'rgba(56,189,248,0)');
      c.fillStyle = grad;
      c.beginPath();
      c.moveTo(cx - w * 0.38, cy - h / 2 + 4);
      c.lineTo(cx - w * 0.85, cy - h / 2 - 42);
      c.lineTo(cx + w * 0.85, cy - h / 2 - 42);
      c.lineTo(cx + w * 0.38, cy - h / 2 + 4);
      c.closePath();
      c.fill();
    }
    // 8-zone USS radar arcs when slow or R
    if ((S.speed <= 25 && S.gear !== 'P') || S.gear === 'R') {
      c.strokeStyle = S.gear === 'R' ? '#f59e0b' : '#34d399';
      c.lineWidth = 3.5;
      c.beginPath(); c.arc(cx, cy - h / 2 - 2, w * 0.45, Math.PI * 1.2, Math.PI * 1.8); c.stroke();
      c.beginPath(); c.arc(cx, cy + h / 2 + 2, w * 0.45, Math.PI * 0.2, Math.PI * 0.8); c.stroke();
    }
    if (img && img.complete) {
      c.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    }
    // Rear fog / Braking red taillight glow
    if (S.braking || S.rearFog) {
      c.fillStyle = S.braking ? 'rgba(239,68,68,0.90)' : 'rgba(245,158,11,0.88)';
      c.fillRect(cx - w * 0.36, cy + h / 2 - 8, w * 0.72, 5);
    }
    // Blinking turn signals on car body
    if (S.turn !== '0' && S.blinkOn) {
      c.fillStyle = '#fbbf24';
      const sx = S.turn === 'L' ? cx - w * 0.46 : cx + w * 0.46;
      c.beginPath(); c.arc(sx, cy - h * 0.36, 4.5, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(sx, cy + h * 0.38, 4.5, 0, Math.PI * 2); c.fill();
    }
    // Door open red indicator
    if (S.doorOpen) {
      c.fillStyle = 'rgba(244,63,94,0.85)';
      roundRectPath(c, cx - w * 0.65, cy - 12, 22, 24, 5);
      c.fill();
      c.fillStyle = '#fff'; c.font = 'bold 11px sans-serif'; c.textAlign = 'center';
      c.fillText('門', cx - w * 0.65 + 11, cy + 4);
    }
  }

  function drawCommonHud(c, W, H, splitMode = false) {
    // Side vignettes
    const gL = c.createLinearGradient(0, 0, splitMode ? 350 : 280, 0);
    gL.addColorStop(0, splitMode ? 'rgba(5,11,22,1)' : 'rgba(4,10,20,0.92)');
    gL.addColorStop(0.75, splitMode ? 'rgba(6,15,30,0.94)' : 'rgba(4,10,20,0.45)');
    gL.addColorStop(1, 'rgba(4,10,20,0)');
    c.fillStyle = gL; c.fillRect(0, 0, splitMode ? 350 : 280, H);

    const gR = c.createLinearGradient(W, 0, W - (splitMode ? 350 : 280), 0);
    gR.addColorStop(0, splitMode ? 'rgba(5,11,22,1)' : 'rgba(4,10,20,0.92)');
    gR.addColorStop(0.75, splitMode ? 'rgba(6,15,30,0.94)' : 'rgba(4,10,20,0.45)');
    gR.addColorStop(1, 'rgba(4,10,20,0)');
    c.fillStyle = gR; c.fillRect(W - (splitMode ? 350 : 280), 0, splitMode ? 350 : 280, H);

    const gB = c.createLinearGradient(0, H, 0, H - 96);
    gB.addColorStop(0, 'rgba(4,10,20,0.94)');
    gB.addColorStop(1, 'rgba(4,10,20,0)');
    c.fillStyle = gB; c.fillRect(0, H - 96, W, 96);

    // Top-left status lights
    c.textAlign = 'left';
    c.font = 'bold 13px sans-serif';
    c.fillStyle = S.ready ? '#22e58a' : '#64748b';
    c.fillText(S.ready ? '● READY' : '○ STANDBY', 24, 32);
    c.fillStyle = S.lightMode > 0 ? '#38bdf8' : '#64748b';
    c.fillText(LIGHT_NAMES[S.lightMode], 116, 32);
    c.fillStyle = DRIVE_COLORS[S.driveMode];
    c.fillText(DRIVE_NAMES[S.driveMode], 186, 32);
    if (S.rearFog) {
      c.fillStyle = '#fbbf24';
      c.fillText('● 後霧燈', 246, 32);
    }

    // Google Nav card (authentic dark-green Google Maps turn banner!)
    c.fillStyle = 'rgba(13,101,45,0.92)';
    roundRectPath(c, 22, 48, 244, 70, 12); c.fill();
    c.strokeStyle = 'rgba(129,201,149,0.5)'; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = '#ffffff'; c.font = 'bold 28px sans-serif'; c.fillText('↱', 36, 91);
    c.fillStyle = '#fff'; c.font = 'bold 18px sans-serif'; c.fillText('350 公尺 右轉', 74, 77);
    c.fillStyle = '#d1fae5'; c.font = '12.5px sans-serif'; c.fillText('往 市政路 · 16:58 抵達', 74, 101);

    // Authentic Aegis Widget (ClusterCanvasView.kt drawAegisState + Alert Card!)
    // - P 檔模擬未開啟: crimson pill "🛡 神盾 未開啟"
    // - D 檔自動開啟: if aegisAlert ON -> full speedcam alert card; if aegisAlert OFF -> emerald pill "🛡 神盾 運行中"
    if (!S.aegisRunning) {
      c.fillStyle = 'rgba(58, 15, 24, 0.88)';
      roundRectPath(c, 22, 132, 186, 36, 18); c.fill();
      c.strokeStyle = 'rgba(248, 113, 113, 0.65)'; c.lineWidth = 1.6; c.stroke();
      c.fillStyle = '#f87171'; c.font = 'bold 14px sans-serif'; c.textAlign = 'left';
      c.fillText('🛡 神盾 未開啟', 36, 155);
      c.fillStyle = '#fca5a5'; c.font = '11px sans-serif';
      c.fillText('（入D檔自動開）', 132, 155);
    } else if (S.aegisAlert) {
      const over = S.speed > 70;
      c.fillStyle = over && S.blinkOn ? 'rgba(185,28,28,0.92)' : 'rgba(46,12,22,0.92)';
      roundRectPath(c, 22, 132, 244, 66, 12); c.fill();
      c.strokeStyle = '#f43f5e'; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#ef4444'; roundRectPath(c, 34, 147, 28, 32, 6); c.fill();
      c.fillStyle = '#fff'; c.font = 'bold 16px sans-serif'; c.textAlign = 'center'; c.fillText('固', 48, 169);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(86, 163, 19, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#ef4444'; c.lineWidth = 4; c.stroke();
      c.fillStyle = '#0f172a'; c.font = '900 15px sans-serif'; c.fillText('70', 86, 169);
      c.textAlign = 'left'; c.fillStyle = '#fecdd3'; c.font = 'bold 12px sans-serif';
      c.fillText(over ? '⚠ 超速請減速！' : '固定式測速照相', 116, 157);
      c.fillStyle = '#fff'; c.font = 'bold 17px sans-serif';
      c.fillText(`${Math.max(10, Math.round(S.aegisDist))} m`, 116, 181);
      c.fillStyle = '#34d399'; c.font = 'bold 10.5px sans-serif';
      c.fillText('● 神盾運行', 194, 180);
    } else {
      c.fillStyle = 'rgba(11, 21, 34, 0.85)';
      roundRectPath(c, 22, 132, 144, 36, 18); c.fill();
      c.strokeStyle = 'rgba(52, 211, 153, 0.6)'; c.lineWidth = 1.6; c.stroke();
      c.fillStyle = '#34d399'; c.font = 'bold 14px sans-serif'; c.textAlign = 'left';
      c.fillText('🛡 神盾 運行中', 36, 155);
    }

    // Bottom-Left Speed & Power Bar
    c.textAlign = 'left';
    c.fillStyle = '#ffffff';
    c.font = 'italic 800 72px sans-serif';
    c.fillText(`${Math.round(S.speed)}`, 24, H - 72);
    c.fillStyle = '#94a3b8'; c.font = 'bold 16px sans-serif';
    c.fillText('km/h', 124, H - 74);

    // Power / Regen Bar
    c.fillStyle = '#1e293b'; roundRectPath(c, 24, H - 54, 232, 10, 5); c.fill();
    const mid = 24 + 116;
    if (S.braking) {
      c.fillStyle = '#34d399';
      roundRectPath(c, mid - 72, H - 54, 72, 10, 5); c.fill();
    } else if (S.throttle > 0.05 || S.speed > 5) {
      const pw = Math.min(114, 18 + S.throttle * 95 + (S.speed / 160) * 30);
      const pg = c.createLinearGradient(mid, 0, mid + 116, 0);
      pg.addColorStop(0, '#f59e0b'); pg.addColorStop(1, '#ef4444');
      c.fillStyle = pg;
      roundRectPath(c, mid, H - 54, pw, 10, 5); c.fill();
    }
    c.fillStyle = '#34d399'; c.font = 'bold 11px sans-serif'; c.fillText('◄ 動能回收', 24, H - 28);
    c.fillStyle = '#fb7185'; c.textAlign = 'right'; c.fillText('動力輸出 ►', 256, H - 28);

    // Right side: Trip, Persistent Car, Battery & Range
    c.textAlign = 'right';
    c.fillStyle = '#e2e8f0'; c.font = 'bold 15px sans-serif';
    c.fillText(`行程 A  ${S.tripA.toFixed(1)} km`, W - 24, 34);
    c.fillStyle = '#94a3b8'; c.font = '12.5px sans-serif';
    c.fillText(`總里程 ${S.odo.toLocaleString()} km`, W - 24, 54);

    drawPersistentCar(c, W - 96, 178, 176);

    const rangeKm = Math.round(S.soc * S.kmPerPct);
    c.textAlign = 'right';
    c.fillStyle = S.charging ? '#34d399' : '#94a3b8';
    c.font = 'bold 12px sans-serif';
    c.fillText(S.charging ? '⚡ 充電中 +10.8 kW · 預計 18:10' : `可行駛電量（1% = ${S.kmPerPct.toFixed(1)} km）`, W - 24, H - 96);
    c.fillStyle = S.charging ? '#34d399' : '#38bdf8';
    c.font = 'bold 28px sans-serif';
    c.fillText(`${S.soc}% · ${rangeKm} km`, W - 24, H - 62);
    c.fillStyle = '#1e293b'; roundRectPath(c, W - 244, H - 48, 220, 11, 5.5); c.fill();
    c.fillStyle = S.charging ? '#34d399' : '#38bdf8';
    roundRectPath(c, W - 244, H - 48, 220 * (S.soc / 100), 11, 5.5); c.fill();

    // Bottom-Center Dock (Clock · ADAS · Gear)
    c.fillStyle = 'rgba(10,18,32,0.92)';
    roundRectPath(c, 330, H - 56, 620, 42, 21); c.fill();
    c.strokeStyle = 'rgba(148,163,184,0.3)'; c.lineWidth = 1.2; c.stroke();
    const now = new Date();
    const hm = now.toTimeString().slice(0, 5);
    const weekDay = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
    const dateStr = `${now.getMonth() + 1}月${now.getDate()}日 週${weekDay}`;
    c.textAlign = 'left'; c.fillStyle = '#cbd5e1'; c.font = 'bold 15px sans-serif';
    c.fillText(`24.5°C  ·  ${hm}`, 362, H - 30);

    // ADAS pill (PR #34: distinct amber pause/overheat vs red FCW / flashing AEB warning!)
    c.textAlign = 'center';
    if (S.adasWarn === 1) {
      c.fillStyle = '#fbbf24';
      c.font = 'bold 14.5px sans-serif';
      c.fillText('⚠ ADAS 暫停／異常（日曬高溫）', 640, H - 30);
    } else if (S.adasWarn === 2) {
      c.fillStyle = '#f87171';
      c.font = 'bold 15px sans-serif';
      c.fillText('⚠ 前方碰撞預警 · 請減速', 640, H - 30);
    } else if (S.adasWarn === 3) {
      c.fillStyle = S.blinkOn ? '#ef4444' : '#fca5a5';
      c.font = '900 15.5px sans-serif';
      c.fillText('⚠ AEB 緊急煞車作動中！', 640, H - 30);
    } else {
      c.fillStyle = S.accMode > 0 ? '#6ee7b7' : '#64748b';
      c.font = 'bold 15px sans-serif';
      c.fillText(`${ACC_NAMES[S.accMode]}${S.lkaOn ? ' · 車道置中 ▰▰▰▱' : ''}`, 640, H - 30);
    }

    // P R N D gear strip
    ['P', 'R', 'N', 'D'].forEach((g, idx) => {
      const gx = 835 + idx * 28;
      c.fillStyle = g === S.gear ? (g === 'R' ? '#f43f5e' : g === 'D' ? '#34d399' : '#38bdf8') : '#475569';
      c.font = g === S.gear ? '900 18px sans-serif' : 'bold 16px sans-serif';
      c.fillText(g, gx, H - 29);
    });
  }

  function drawTopStripsAndBvm(c, W, H) {
    // Narrow-lane ahead strip (<20 km/h when enabled & not R/P) OR Rear mirror strip (when enabled)
    const showAhead = S.stripAheadOn && S.gear === 'D' && S.speed < 20;
    const showRear = !showAhead && S.stripRearOn && S.gear !== 'R';
    if (showAhead || showRear) {
      const sw = 540, sh = showAhead ? 136 : 104;
      const sx = (W - sw) / 2, sy = 16;
      c.save();
      roundRectPath(c, sx, sy, sw, sh, 10); c.clip();
      const im = showAhead ? IMG.simNarrow : IMG.simRear;
      if (im && im.complete) c.drawImage(im, sx, sy, sw, sh);
      if (showAhead) {
        c.fillStyle = '#050b16'; c.fillRect(sx + sw / 2 - 2, sy, 4, sh);
        c.strokeStyle = '#ff8a00'; c.lineWidth = 3.5; c.setLineDash([10, 7]);
        c.beginPath(); c.moveTo(sx + 166, sy + 28); c.lineTo(sx + 142, sy + sh - 4); c.stroke();
        c.beginPath(); c.moveTo(sx + sw - 166, sy + 28); c.lineTo(sx + sw - 142, sy + sh - 4); c.stroke();
        c.setLineDash([]);
        c.beginPath(); c.moveTo(sx + 166, sy + 28); c.lineTo(sx + 206, sy + 28); c.stroke();
        c.beginPath(); c.moveTo(sx + sw - 206, sy + 28); c.lineTo(sx + sw - 166, sy + 28); c.stroke();
      }
      c.restore();
      c.strokeStyle = showAhead ? '#f59e0b' : '#22d3ee'; c.lineWidth = 2.4;
      roundRectPath(c, sx, sy, sw, sh, 10); c.stroke();
      c.fillStyle = 'rgba(5,11,22,0.84)'; roundRectPath(c, sx + 10, sy + 8, 178, 22, 6); c.fill();
      c.fillStyle = showAhead ? '#fde68a' : '#67e8f9'; c.font = 'bold 12px sans-serif'; c.textAlign = 'left';
      c.fillText(showAhead ? '窄巷前畫面（<20 km/h 自動）' : '170° 長條電子後視鏡（防眩）', sx + 18, sy + 23);
    }

    // Turn Signal Chevron + Live BVM Side Camera Window!
    if (S.turn !== '0') {
      const isL = S.turn === 'L';
      if (S.blinkOn) {
        c.fillStyle = '#22ee66';
        c.font = '900 32px sans-serif';
        c.textAlign = 'center';
        c.fillText(isL ? '◄' : '►', isL ? 320 : W - 320, 42);
      }
      const bw = 276, bh = 166;
      const bx = isL ? 286 : W - 286 - bw;
      const by = 56;
      c.save();
      roundRectPath(c, bx, by, bw, bh, 12); c.clip();
      if (IMG.simBvm && IMG.simBvm.complete) {
        if (!isL) {
          c.translate(bx + bw, by); c.scale(-1, 1);
          c.drawImage(IMG.simBvm, 0, 0, bw, bh);
        } else {
          c.drawImage(IMG.simBvm, bx, by, bw, bh);
        }
      }
      c.restore();
      c.strokeStyle = '#34d399'; c.lineWidth = 2.6;
      roundRectPath(c, bx, by, bw, bh, 12); c.stroke();
      c.fillStyle = 'rgba(5,11,22,0.86)'; roundRectPath(c, bx + 8, by + 8, 132, 22, 6); c.fill();
      c.fillStyle = '#6ee7b7'; c.font = 'bold 11.5px sans-serif'; c.textAlign = 'left';
      c.fillText(isL ? '左 USB 盲點鏡頭 BVM' : '右 USB 盲點鏡頭 BVM', bx + 15, by + 23);
    }
  }

  function drawRacingHud(c, W, H) {
    c.fillStyle = '#060910'; c.fillRect(0, 0, W, H);
    const eng = window.N7Audio.getEngineLiveState();
    const dispSpeed = (eng.active && eng.demoActive) ? eng.speedKmh : S.speed;
    const dispGear = (eng.active && eng.demoActive) ? eng.gear : S.gear;
    const dispThrottle = (eng.active && eng.demoActive) ? eng.throttle : S.throttle;
    const maxRpmK = eng.active ? Math.max(8, Math.ceil(window.N7Audio.SUPERCAR_PRESETS[S.supercarIdx].redline / 1000)) : 8;
    const redStartK = maxRpmK >= 10 ? 8.5 : maxRpmK >= 9 ? 7.8 : 6.5;
    const rpmK = eng.active
      ? Math.min(maxRpmK, eng.rpm / 1000)
      : (!S.ready ? 0 : (dispGear === 'P' || dispGear === 'N') ? 0.85 :
        Math.min(7.9, 0.9 + (dispSpeed / 220) * 5.2 + dispThrottle * 2.2));
    const kw = S.braking ? -28 : Math.round(dispThrottle * 145 + (dispSpeed / 220) * 45);

    // Top 24-LED shift bar
    const lit = Math.round((rpmK / (maxRpmK * 0.96)) * 24);
    for (let i = 0; i < 24; i++) {
      const lx = 330 + i * 26;
      const on = i < lit;
      c.fillStyle = !on ? '#1d1218' : i < 10 ? '#22c55e' : i < 17 ? '#f59e0b' : '#ef4444';
      roundRectPath(c, lx, 14, 20, 11, 3); c.fill();
    }

    function drawDial(cx, cy, r, maxVal, val, stepMaj, stepMin, redFrom, unit, centerTxt, subTxt) {
      const g = c.createRadialGradient(cx, cy, 10, cx, cy, r);
      g.addColorStop(0, '#141e30'); g.addColorStop(0.85, '#090e18'); g.addColorStop(1, '#05080f');
      c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#94a3b8'; c.lineWidth = 3.5; c.stroke();
      c.strokeStyle = 'rgba(239,68,68,0.45)'; c.lineWidth = 2;
      c.beginPath(); c.arc(cx, cy, r - 9, 0, Math.PI * 2); c.stroke();

      const start = 150 * Math.PI / 180, sweep = 240 * Math.PI / 180;
      const tr = r - 24;
      c.strokeStyle = '#1a2332'; c.lineWidth = 10;
      c.beginPath(); c.arc(cx, cy, tr, start, start + sweep); c.stroke();

      if (redFrom !== null) {
        const rs = start + (redFrom / maxVal) * sweep;
        c.strokeStyle = '#ff1e32'; c.lineWidth = 11;
        c.beginPath(); c.arc(cx, cy, tr, rs, start + sweep); c.stroke();
      }
      const frac = Math.min(1, Math.max(0, val / maxVal));
      if (frac > 0.005) {
        c.strokeStyle = val >= (redFrom || 999) ? '#ff2438' : (unit === 'KM/H' ? '#38bdf8' : '#f59e0b');
        c.lineWidth = 10;
        c.beginPath(); c.arc(cx, cy, tr, start, start + sweep * frac); c.stroke();
      }

      // Ticks & Numbers
      for (let v = 0; v <= maxVal + 0.001; v += stepMin) {
        const a = start + (v / maxVal) * sweep;
        const maj = Math.abs(v % stepMaj) < 0.01 || Math.abs((v % stepMaj) - stepMaj) < 0.01;
        const isRed = redFrom !== null && v >= redFrom;
        c.strokeStyle = isRed ? '#ff2a3c' : (maj ? '#f1f5f9' : '#64748b');
        c.lineWidth = maj ? 3.2 : 1.6;
        const r1 = r - (maj ? 34 : 24), r2 = r - 12;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        c.stroke();
        if (maj) {
          c.fillStyle = isRed ? '#ff4d5a' : '#e2e8f0';
          c.font = unit === 'KM/H' ? 'bold 15px sans-serif' : 'italic 800 20px sans-serif';
          c.textAlign = 'center';
          const lr = r - 56;
          c.fillText(`${Math.round(v)}`, cx + Math.cos(a) * lr, cy + Math.sin(a) * lr + 6);
        }
      }

      c.fillStyle = '#94a3b8'; c.font = 'bold 13px sans-serif'; c.textAlign = 'center';
      c.fillText(unit, cx, cy - r * 0.24);
      c.fillStyle = unit === 'KM/H' ? '#ffffff' : '#ff8a65';
      c.font = unit === 'KM/H' ? 'italic 800 46px sans-serif' : 'bold 24px sans-serif';
      c.fillText(centerTxt, cx, cy + r * 0.45);
      c.fillStyle = unit === 'KM/H' ? DRIVE_COLORS[S.driveMode] : '#cbd5e1';
      c.font = 'bold 14px sans-serif';
      c.fillText(subTxt, cx, cy + r * 0.66);

      // Analog Needle
      const na = start + frac * sweep;
      c.save(); c.translate(cx, cy); c.rotate(na + Math.PI / 2);
      c.fillStyle = '#ff2438';
      c.beginPath(); c.moveTo(-6, 18); c.lineTo(0, -(r - 22)); c.lineTo(6, 18); c.closePath(); c.fill();
      c.restore();
      c.fillStyle = '#1e293b'; c.beginPath(); c.arc(cx, cy, 13, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#cbd5e1'; c.lineWidth = 2.4; c.stroke();
      c.fillStyle = '#ff2438'; c.beginPath(); c.arc(cx, cy, 5, 0, Math.PI * 2); c.fill();
    }

    drawDial(206, 254, 178, maxRpmK, rpmK, 1, 0.5, redStartK, '×1000 RPM', `${kw >= 0 ? '+' : ''}${kw} kW`, eng.demoActive ? '▶ 9秒實機示範中' : `TRIP ${S.tripA.toFixed(1)} km`);
    drawDial(W - 206, 254, 178, 220, dispSpeed, 20, 10, 180, 'KM/H', `${Math.round(dispSpeed)}`, DRIVE_NAMES[S.driveMode]);

    // Center Gear Box + Persistent Car + TPMS + Analog Fuel Gauge
    const gearDisp = (dispGear === 'D' && eng.active) ? `D${eng.virtualGear}` : dispGear;
    c.fillStyle = '#0d131d'; roundRectPath(c, 424, 52, 112, 132, 16); c.fill();
    c.strokeStyle = dispGear === 'R' ? '#f43f5e' : '#22e58a'; c.lineWidth = 2.2; c.stroke();
    c.fillStyle = '#94a3b8'; c.font = 'bold 12px sans-serif'; c.textAlign = 'center'; c.fillText('GEAR', 480, 74);
    c.fillStyle = dispGear === 'R' ? '#f43f5e' : '#22e58a'; c.font = gearDisp.length > 1 ? 'italic 900 46px sans-serif' : 'italic 900 62px sans-serif';
    c.fillText(gearDisp, 480, 142);

    drawPersistentCar(c, 600, 142, 178);

    c.fillStyle = '#0d131d'; roundRectPath(c, 666, 52, 194, 132, 16); c.fill();
    c.strokeStyle = 'rgba(203,213,225,0.28)'; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = '#94a3b8'; c.font = 'bold 12px sans-serif'; c.textAlign = 'center'; c.fillText('四輪胎壓 ＆ 胎溫', 763, 74);
    c.font = 'bold 14px sans-serif'; c.textAlign = 'left'; c.fillStyle = '#34d399';
    c.fillText('FL 38 · 34°C', 678, 112); c.fillText('FR 38 · 34°C', 772, 112);
    c.fillText('RL 38 · 33°C', 678, 154); c.fillText('RR 38 · 33°C', 772, 154);

    // Analog Fuel Gauge Box
    c.fillStyle = '#0d131d'; roundRectPath(c, 424, 286, 436, 124, 16); c.fill();
    c.strokeStyle = 'rgba(203,213,225,0.28)'; c.lineWidth = 1.4; c.stroke();
    const fcx = 532, fcy = 382, fr = 72;
    const fStart = 190 * Math.PI / 180, fSweep = 160 * Math.PI / 180;
    c.strokeStyle = '#1e293b'; c.lineWidth = 9; c.beginPath(); c.arc(fcx, fcy, fr, fStart, fStart + fSweep); c.stroke();
    c.strokeStyle = '#ef4444'; c.lineWidth = 9; c.beginPath(); c.arc(fcx, fcy, fr, fStart, fStart + fSweep * 0.2); c.stroke();
    c.strokeStyle = '#22e58a'; c.lineWidth = 8; c.beginPath(); c.arc(fcx, fcy, fr, fStart, fStart + fSweep * (S.soc / 100)); c.stroke();
    const fAng = fStart + (S.soc / 100) * fSweep;
    c.save(); c.translate(fcx, fcy); c.rotate(fAng + Math.PI / 2);
    c.fillStyle = '#ff6b35'; c.beginPath(); c.moveTo(-4, 8); c.lineTo(0, -64); c.lineTo(4, 8); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = '#cbd5e1'; c.beginPath(); c.arc(fcx, fcy, 6, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ff4d5a'; c.font = 'bold 14px sans-serif'; c.textAlign = 'right'; c.fillText('E', fcx - fr - 8, fcy);
    c.fillStyle = '#e2e8f0'; c.textAlign = 'left'; c.fillText('F', fcx + fr + 8, fcy);
    c.fillStyle = '#94a3b8'; c.textAlign = 'center'; c.font = 'bold 11px sans-serif'; c.fillText('FUEL', fcx, fcy - 28);

    c.textAlign = 'left'; c.fillStyle = '#94a3b8'; c.font = '13px sans-serif';
    c.fillText(`油表電量 · 1% = ${S.kmPerPct.toFixed(1)} km`, 650, 326);
    c.fillStyle = '#ffffff'; c.font = 'bold 34px sans-serif';
    c.fillText(`${S.soc}%`, 650, 376);
    c.fillStyle = '#38bdf8'; c.font = 'bold 26px sans-serif';
    c.fillText(`${Math.round(S.soc * S.kmPerPct)} km`, 738, 376);

    // Bottom ADAS Strip
    c.fillStyle = 'rgba(16,185,129,0.16)'; roundRectPath(c, 424, 426, 436, 34, 17); c.fill();
    c.strokeStyle = 'rgba(52,211,153,0.45)'; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = '#6ee7b7'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center';
    c.fillText(`${ACC_NAMES[S.accMode]}${S.lkaOn ? ' · 車道置中 ▰▰▰▱' : ''}  |  24.5°C`, 642, 448);

    return rpmK;
  }

  function drawAroundFull(c, W, H) {
    // Dynamic curved 3D road + animated vehicles responding to steering angle!
    c.fillStyle = '#101a24'; c.fillRect(0, 0, W, H);
    const bend = (S.steerDeg / 450) * 180;
    if (IMG.around3d && IMG.around3d.complete) {
      c.save();
      // Subtle lateral shift with steering so the 3D scene feels alive
      c.translate(bend * 0.25, 0);
      c.drawImage(IMG.around3d, -40, 0, W + 80, H);
      c.restore();
    }
    // Animated dynamic lane curve overlay reacting to steering wheel
    c.strokeStyle = 'rgba(56,189,248,0.42)';
    c.lineWidth = 3;
    c.setLineDash([18, 16]);
    c.lineDashOffset = -S.roadOffset * 2.5;
    [-125, 125].forEach(dx => {
      c.beginPath();
      c.moveTo(W / 2 + dx, H);
      c.quadraticCurveTo(W / 2 + dx * 0.6 + bend * 0.35, H * 0.45, W / 2 + dx * 0.22 + bend, 40);
      c.stroke();
    });
    c.setLineDash([]);

    // Lead car distance pill (pulsing gently with speed)
    const leadDist = Math.max(6, Math.round(10 + Math.sin(S.t * 1.2) * 2));
    c.fillStyle = 'rgba(11,42,58,0.92)';
    roundRectPath(c, W / 2 - 22 + bend * 0.45, 58, 72, 30, 15); c.fill();
    c.strokeStyle = 'rgba(56,170,235,0.7)'; c.lineWidth = 1.6; c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 16px sans-serif'; c.textAlign = 'center';
    c.fillText(`${leadDist} m`, W / 2 + 14 + bend * 0.45, 78);

    drawCommonHud(c, W, H, false);
  }

  function drawSentryCluster(c, W, H) {
    const pulse = 0.5 + 0.5 * Math.sin(S.t * 3.0);
    if (S.sentryStyle === 'E') {
      // PR #34 Style E: STARK INDUSTRIES MARK 85 J.A.R.V.I.S. 12.3" HUD
      c.fillStyle = '#050810'; c.fillRect(0, 0, W, H);
      const rg = c.createRadialGradient(W / 2, H * 0.48, 20, W / 2, H * 0.48, 340);
      rg.addColorStop(0, `rgba(56,189,248,${0.26 + pulse * 0.14})`);
      rg.addColorStop(0.55, 'rgba(185,28,28,0.14)');
      rg.addColorStop(1, 'rgba(5,8,16,0)');
      c.fillStyle = rg; c.fillRect(0, 0, W, H);
      // Rotating J.A.R.V.I.S. HUD arcs
      c.save();
      c.translate(W / 2, H * 0.47);
      [112, 146, 178].forEach((r, idx) => {
        c.save();
        c.rotate(S.t * (idx % 2 === 0 ? 0.45 : -0.32) + idx);
        c.strokeStyle = idx === 1 ? 'rgba(251,191,36,0.58)' : 'rgba(56,189,248,0.68)';
        c.lineWidth = idx === 0 ? 3.5 : 2;
        c.setLineDash(idx === 1 ? [38, 18] : [65, 22]);
        c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
        c.restore();
      });
      c.setLineDash([]);
      // Glowing Arc Reactor core
      const ag = c.createRadialGradient(0, 0, 4, 0, 0, 56);
      ag.addColorStop(0, '#ffffff');
      ag.addColorStop(0.32, '#7dd3fc');
      ag.addColorStop(0.72, `rgba(14,165,233,${0.55 + pulse * 0.3})`);
      ag.addColorStop(1, 'rgba(14,165,233,0)');
      c.fillStyle = ag;
      c.beginPath(); c.arc(0, 0, 56, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#bae6fd'; c.lineWidth = 3;
      c.beginPath(); c.arc(0, 0, 40, 0, Math.PI * 2); c.stroke();
      c.restore();
      // Left & Right J.A.R.V.I.S. Telemetry Cards
      c.fillStyle = 'rgba(8,20,36,0.84)';
      roundRectPath(c, 42, 92, 330, 260, 16); c.fill();
      roundRectPath(c, W - 372, 92, 330, 260, 16); c.fill();
      c.strokeStyle = 'rgba(56,189,248,0.52)'; c.lineWidth = 1.6; c.stroke();
      c.textAlign = 'left';
      c.fillStyle = '#38bdf8'; c.font = 'bold 14px sans-serif'; c.fillText('J.A.R.V.I.S. // MARK 85 SENTRY', 66, 130);
      c.fillStyle = '#f87171'; c.font = '900 28px sans-serif'; c.fillText('● TARGET TRACKING', 66, 178);
      c.fillStyle = '#e2e8f0'; c.font = 'bold 18px sans-serif';
      c.fillText(`AZIMUTH  ${Math.round(S.gazeX * 45)}°   PITCH  ${Math.round(-S.gazeY * 18)}°`, 66, 226);
      c.fillStyle = '#7dd3fc'; c.font = '15px sans-serif';
      c.fillText('4× 魚眼即時鎖定 · 15.6" 中控轉頭警戒中', 66, 272);
      c.fillStyle = '#fbbf24'; c.font = 'bold 15px sans-serif';
      c.fillText('HEXAGON DSP · 14.3ms AI ACTIVE', 66, 316);
      c.textAlign = 'right';
      c.fillStyle = '#fbbf24'; c.font = 'bold 14px sans-serif'; c.fillText('ARC REACTOR POWER', W - 66, 130);
      c.fillStyle = '#ffffff'; c.font = '900 42px sans-serif'; c.fillText(`${S.soc}%`, W - 66, 188);
      c.fillStyle = '#7dd3fc'; c.font = 'bold 22px sans-serif'; c.fillText(`${Math.round(S.soc * S.kmPerPct)} km RANGE`, W - 66, 232);
      c.fillStyle = '#34d399'; c.font = 'bold 17px sans-serif'; c.fillText('● GT6 48°C · 四門已上鎖', W - 66, 286);
      c.fillStyle = '#94a3b8'; c.font = '14px sans-serif'; c.fillText('移動中控畫面游標可測試即時轉頭', W - 66, 322);
      c.textAlign = 'center';
      c.fillStyle = '#e0f2fe'; c.font = '900 22px sans-serif';
      c.fillText('STARK SENTRY PROTOCOL · DUAL SCREEN', W / 2, H - 36);
    } else if (S.sentryStyle === 'A') {
      c.fillStyle = '#020306'; c.fillRect(0, 0, W, H);
      const gx = S.gazeX * 18, gy = S.gazeY * 12;
      const rg = c.createRadialGradient(W / 2, H * 0.45, 20, W / 2, H * 0.45, 260);
      rg.addColorStop(0, `rgba(255,36,56,${0.48 + pulse * 0.2})`);
      rg.addColorStop(1, 'rgba(2,3,6,0)');
      c.fillStyle = rg; c.fillRect(0, 0, W, H);
      [130, 165, 200].forEach((r, i) => {
        c.strokeStyle = `rgba(255,34,51,${0.32 - i * 0.09})`;
        c.lineWidth = 2; c.beginPath(); c.arc(W / 2, H * 0.45, r + pulse * 8, 0, Math.PI * 2); c.stroke();
      });
      c.fillStyle = '#0e131b'; c.beginPath(); c.arc(W / 2, H * 0.45, 102, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#ff2438'; c.lineWidth = 5; c.stroke();
      const cg = c.createRadialGradient(W / 2 + gx, H * 0.45 + gy, 4, W / 2 + gx * 0.5, H * 0.45 + gy * 0.5, 58);
      cg.addColorStop(0, '#fff5f5'); cg.addColorStop(0.28, '#ff2a3c'); cg.addColorStop(1, '#26060b');
      c.fillStyle = cg; c.beginPath(); c.arc(W / 2 + gx * 0.4, H * 0.45 + gy * 0.4, 58, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.font = '900 34px sans-serif'; c.textAlign = 'center';
      c.fillText('HAL-9000 SENTRY MODE', W / 2, H - 72);
      c.fillStyle = '#b8c7d6'; c.font = '18px sans-serif';
      c.fillText('360° 四鏡頭雙螢幕紅眼追蹤中（可於 n7 Pro 切換樣式 E / A / B / C / D）', W / 2, H - 36);
    } else if (S.sentryStyle === 'B') {
      c.fillStyle = '#040a12'; c.fillRect(0, 0, W, H);
      const r = 185;
      c.strokeStyle = 'rgba(56,189,248,0.65)'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(W / 2, H / 2, r, 0, Math.PI * 2); c.stroke();
      c.fillStyle = 'rgba(56,189,248,0.14)';
      c.beginPath(); c.moveTo(W / 2, H / 2);
      c.arc(W / 2, H / 2, r, S.t % (Math.PI * 2), (S.t % (Math.PI * 2)) + 0.9);
      c.closePath(); c.fill();
      if (IMG.carTop && IMG.carTop.complete) c.drawImage(IMG.carTop, W / 2 - 46, H / 2 - 92, 92, 184);
      // Left & Right glass cards
      c.fillStyle = 'rgba(13,24,38,0.88)';
      roundRectPath(c, 52, 110, 310, 250, 20); c.fill();
      roundRectPath(c, W - 362, 110, 310, 250, 20); c.fill();
      c.strokeStyle = 'rgba(56,189,248,0.45)'; c.stroke();
      c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = 'bold 26px sans-serif'; c.fillText('哨兵監控中', 82, 165);
      c.fillStyle = '#ff4d5a'; c.font = '900 32px sans-serif'; c.fillText('● REC 360°', 82, 224);
      c.fillStyle = '#cbd5e1'; c.font = '18px sans-serif'; c.fillText('靈敏度：中 · 事件 0 筆', 82, 286);
      c.textAlign = 'right'; c.fillStyle = '#fff'; c.font = 'bold 34px sans-serif'; c.fillText(`${S.soc}% · ${Math.round(S.soc * S.kmPerPct)} km`, W - 82, 185);
      c.fillStyle = '#22e58a'; c.font = 'bold 22px sans-serif'; c.fillText('GT6 48°C 正常', W - 82, 252);
      c.fillStyle = '#38bdf8'; c.fillText('P 檔 360° 戒備中', W - 82, 310);
    } else if (S.sentryStyle === 'C') {
      c.fillStyle = '#000000'; c.fillRect(0, 0, W, H);
      c.strokeStyle = '#ff3848'; c.lineWidth = 6;
      c.beginPath(); c.moveTo(W / 2, 95); c.lineTo(W / 2 + 86, 130);
      c.quadraticCurveTo(W / 2 + 88, 250, W / 2, 304);
      c.quadraticCurveTo(W / 2 - 88, 250, W / 2 - 86, 130);
      c.closePath(); c.fillStyle = '#0a1422'; c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.font = 'bold 32px sans-serif'; c.textAlign = 'center';
      c.fillText('● 360° 哨兵警戒中', W / 2, 368);
      c.fillStyle = '#64748b'; c.font = '16px sans-serif';
      c.fillText('OLED 極簡純黑低功耗 · 120s 防烙印漂移', W / 2, 404);
    } else {
      c.fillStyle = '#06090f'; c.fillRect(0, 0, W, H);
      c.strokeStyle = '#ff2a3c'; c.lineWidth = 6; c.beginPath(); c.arc(240, H / 2, 145, 0, Math.PI * 2); c.stroke();
      c.fillStyle = '#ff4d5a'; c.font = '900 44px sans-serif'; c.textAlign = 'center'; c.fillText('● REC', 240, H / 2);
      c.fillStyle = '#cbd5e1'; c.font = '18px sans-serif'; c.fillText('360° 偵測開啟', 240, H / 2 + 42);
      if (IMG.carRear && IMG.carRear.complete) c.drawImage(IMG.carRear, W / 2 - 110, 96, 220, 248);
      c.strokeStyle = '#38bdf8'; c.lineWidth = 6; c.beginPath(); c.arc(W - 240, H / 2, 145, 0, Math.PI * 2); c.stroke();
      c.fillStyle = '#fff'; c.font = '900 48px sans-serif'; c.fillText(`${S.soc}%`, W - 240, H / 2 + 8);
      c.fillStyle = '#7dd3fc'; c.font = '20px sans-serif'; c.fillText(`${Math.round(S.soc * S.kmPerPct)} km`, W - 240, H / 2 + 46);
    }
  }

  function renderClusterFrame() {
    const W = cCanvas.width, H = cCanvas.height;
    ctx.clearRect(0, 0, W, H);

    let rpmK = !S.ready ? 0 : (S.gear === 'P' || S.gear === 'N') ? 0.85 :
      Math.min(7.9, 0.9 + (S.speed / 160) * 5.2 + S.throttle * 2.2);

    // Check PR #34 1.25s Cubic Ease-Out bidirectional zoom morph (map_around <-> around_full)
    let morphProgress = -1;
    if (S.aroundMorphStart > 0) {
      const elapsed = performance.now() - S.aroundMorphStart;
      if (elapsed >= 1250) {
        S.aroundMorphStart = 0;
      } else {
        const raw = Math.max(0, Math.min(1, elapsed / 1250));
        const eased = 1 - Math.pow(1 - raw, 3);
        morphProgress = S.aroundMorphTo === 'around_full' ? eased : (1 - eased);
      }
    }

    if (S.gear === 'P' && S.sentryOn) {
      drawSentryCluster(ctx, W, H);
    } else if (morphProgress >= 0) {
      // Smoothly zoom 3D AroundView card between (284,196,278,198) and full screen (0,0,W,H)
      drawAnimatedMap(ctx, 0, 0, W, H);
      const ax = 284 * (1 - morphProgress);
      const ay = 196 * (1 - morphProgress);
      const aw = 278 + (W - 278) * morphProgress;
      const ah = 198 + (H - 198) * morphProgress;
      const rr = 14 * (1 - morphProgress);
      ctx.save();
      roundRectPath(ctx, ax, ay, aw, ah, rr); ctx.clip();
      const bend = (S.steerDeg / 450) * 180;
      if (IMG.around3d && IMG.around3d.complete) {
        ctx.drawImage(IMG.around3d, ax - 40 + bend * 0.25, ay, aw + 80, ah);
      }
      ctx.restore();
      if (rr > 1) {
        ctx.strokeStyle = `rgba(56,189,248,${(0.85 * (1 - morphProgress)).toFixed(2)})`;
        ctx.lineWidth = 2.4;
        roundRectPath(ctx, ax, ay, aw, ah, rr); ctx.stroke();
      }
      drawCommonHud(ctx, W, H, false);
      drawTopStripsAndBvm(ctx, W, H);
    } else if (S.clusterMode === 'racing') {
      rpmK = drawRacingHud(ctx, W, H);
      drawTopStripsAndBvm(ctx, W, H);
    } else if (S.clusterMode === 'around_full') {
      drawAroundFull(ctx, W, H);
      drawTopStripsAndBvm(ctx, W, H);
    } else {
      const split = S.clusterMode === 'split';
      drawAnimatedMap(ctx, 0, 0, W, H);
      drawCommonHud(ctx, W, H, split);

      // Style 1-B: Floating 3D AroundView card right on top of Full Map (exact ClusterLayoutConfig y=366/720 -> 200/480, zero overlap with top strip!)
      if (S.clusterMode === 'map_around') {
        const ax = 284, ay = 196, aw = 278, ah = 198;
        ctx.save();
        roundRectPath(ctx, ax, ay, aw, ah, 14); ctx.clip();
        if (IMG.around3d && IMG.around3d.complete) {
          ctx.drawImage(IMG.around3d, ax - 80 + (S.steerDeg / 450) * 30, ay, aw + 160, ah);
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(56,189,248,0.8)'; ctx.lineWidth = 2.4;
        roundRectPath(ctx, ax, ay, aw, ah, 14); ctx.stroke();
        ctx.fillStyle = 'rgba(6,16,30,0.88)'; roundRectPath(ctx, ax + 10, ay + 10, 114, 24, 7); ctx.fill();
        ctx.fillStyle = '#7dd3fc'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
        ctx.fillText('● AI 周圍車輛', ax + 18, ay + 26);
      }
      drawTopStripsAndBvm(ctx, W, H);
    }

    // Draw Dual-Screen READY Wave Overlay on top of the 12.3" Cluster (exact ReadyShow.kt!)
    if (S.readyAnimStart > 0) {
      const ms = performance.now() - S.readyAnimStart;
      if (ms >= 0 && ms <= 3000) {
        drawReadyWave(ctx, W, H, ms, true);
      }
    }

    // Update live 48kHz physical waveguide supercar exhaust synthesizer (1:1 port of SupercarWaveguideDsp.kt + inferredThrottle!)
    const pedalActive = accelHeld || S.throttle > 0.02 || S.gear === 'P' || S.gear === 'N';
    window.N7Audio.updateEngine(
      S.gear,
      S.speed,
      S.throttle,
      pedalActive && !sliderPinned,
      S.engineCabin,
      S.engineAvas,
      S.volume * 2.8,
    );
  }

  // ==================== EXACT PORT OF ReadyShow.kt + ReadyWave (DUAL-SCREEN LIGHT WAVE!) ====================
  const READY_RAYS_CLUSTER = (() => {
    let seed = 38;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    return Array.from({ length: 54 }, () => {
      const a = (rnd() - 0.5) * Math.PI;
      return { angle: Math.PI - a, from: rnd(), len: 0.05 + rnd() * 0.12, w: 1.5 + rnd() * 2.5 };
    });
  })();
  const READY_RAYS_CENTER = (() => {
    let seed = 76;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    return Array.from({ length: 46 }, () => {
      const a = (rnd() - 0.5) * Math.PI;
      return { angle: a, from: rnd(), len: 0.05 + rnd() * 0.12, w: 1.2 + rnd() * 2.0 };
    });
  })();

  function readyEase(x) {
    const c = Math.max(0, Math.min(1, x));
    return c * c * (3 - 2 * c);
  }

  function drawReadyWave(c, w, h, ms, isCluster) {
    const LENGTH_MS = 3000, SEAM_MS = 220, SPREAD_MS = 1050, FADE_FROM_MS = 2250;
    const seam = ms < SEAM_MS ? readyEase(ms / SEAM_MS) : (1 - readyEase((ms - SEAM_MS) / 420));
    const t = Math.max(0, Math.min(1, (ms - SEAM_MS * 0.6) / SPREAD_MS));
    const front = (1 - (1 - t) * (1 - t)) * 1.22;
    const all = 1 - readyEase((ms - FADE_FROM_MS) / (LENGTH_MS - FADE_FROM_MS));
    if (all <= 0.005) return;

    const x0 = isCluster ? w : 0;
    const y0 = isCluster ? h * 0.5 : h * 0.36;
    const far = Math.hypot(w, Math.max(y0, h - y0));
    const radius = Math.max(1, (far * front) / 0.925);

    c.save();
    c.globalAlpha = all;

    // 1. Radial emerald-mint shockwave opening from the center seam between both screens!
    const grad = c.createRadialGradient(x0, y0, 0, x0, y0, radius);
    grad.addColorStop(0.0, 'rgba(4,21,18,0.95)');
    grad.addColorStop(0.62, 'rgba(3,17,16,0.95)');
    grad.addColorStop(0.80, 'rgba(6,77,66,0.94)');
    grad.addColorStop(0.895, 'rgba(28,216,174,0.94)');
    grad.addColorStop(0.925, 'rgba(233,255,248,1.0)');
    grad.addColorStop(0.955, 'rgba(52,245,197,0.34)');
    grad.addColorStop(1.0, 'rgba(52,245,197,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);

    // 2. Radial light-spark rays running along with the wavefront
    const gone = 1 - readyEase((front - 0.75) / 0.45);
    if (gone > 0) {
      const rays = isCluster ? READY_RAYS_CLUSTER : READY_RAYS_CENTER;
      c.strokeStyle = `rgba(150,255,226,${(0.62 * gone).toFixed(3)})`;
      c.lineCap = 'round';
      for (const ray of rays) {
        const head = far * front * (0.72 + 0.30 * ray.from);
        const tail = Math.max(0, head - far * ray.len);
        c.lineWidth = ray.w;
        c.beginPath();
        c.moveTo(x0 + Math.cos(ray.angle) * tail, y0 + Math.sin(ray.angle) * tail);
        c.lineTo(x0 + Math.cos(ray.angle) * head, y0 + Math.sin(ray.angle) * head);
        c.stroke();
      }
    }

    // 3. Glowing meeting seam line between the two screens
    if (seam > 0.01) {
      const half = h * 0.5 * seam;
      c.lineCap = 'round';
      const widths = isCluster ? [5, 14, 34, 68] : [3, 9, 22, 44];
      const alphas = [1.0, 0.48, 0.22, 0.10];
      for (let k = 0; k < 4; k++) {
        c.lineWidth = widths[k];
        c.strokeStyle = `rgba(200,255,240,${(alphas[k] * seam).toFixed(3)})`;
        c.beginPath();
        c.moveTo(x0, y0 - half);
        c.lineTo(x0, y0 + half);
        c.stroke();
      }
    }

    // 4. "READY" typography + emerald underline + "可以出發 82% · 246 km" revealed as wavefront passes!
    const cx = w * 0.5;
    const cy = isCluster ? h * 0.5 : h * 0.40;
    const at = Math.hypot(cx - x0, cy - y0) / far;
    const passed = SEAM_MS * 0.6 + SPREAD_MS * (1 - Math.sqrt(1 - Math.max(0, Math.min(1, at / 1.22))));
    const words = readyEase((ms - passed) / 380);
    if (words > 0.01) {
      const fontSize = isCluster ? 98 : 58;
      c.fillStyle = `rgba(236,255,249,${words.toFixed(3)})`;
      c.font = `300 ${fontSize}px "SF Pro Display", "PingFang TC", sans-serif`;
      c.textAlign = 'center';
      // Emulate expanding->condensing letter spacing cleanly on canvas
      const spacing = (0.34 - 0.10 * words) * fontSize;
      const chars = ['R', 'E', 'A', 'D', 'Y'];
      const totalW = chars.reduce((acc, ch) => acc + c.measureText(ch).width, 0) + spacing * (chars.length - 1);
      let px = cx - totalW / 2;
      for (const ch of chars) {
        const cw = c.measureText(ch).width;
        c.fillText(ch, px + cw / 2, cy + fontSize * 0.34);
        px += cw + spacing;
      }
      const lineHalf = (isCluster ? 230 : 120) * words;
      const underY = cy + fontSize * 0.62;
      c.strokeStyle = `rgba(52,245,197,${words.toFixed(3)})`;
      c.lineWidth = isCluster ? 3 : 2.2;
      c.beginPath(); c.moveTo(cx - lineHalf, underY); c.lineTo(cx + lineHalf, underY); c.stroke();

      const subSize = isCluster ? 24 : 15;
      c.fillStyle = `rgba(160,240,220,${(0.92 * words).toFixed(3)})`;
      c.font = `500 ${subSize}px "PingFang TC", sans-serif`;
      c.fillText(`可以出發　${S.soc}% · ${Math.round(S.soc * S.kmPerPct)} km`, cx, underY + subSize * 1.7);
    }

    c.restore();
  }

  function renderCenterReadyCanvas() {
    const cv = document.getElementById('centerReadyCanvas');
    if (S.readyAnimStart <= 0) {
      cv.classList.remove('show');
      return;
    }
    const ms = performance.now() - S.readyAnimStart;
    if (ms > 3000) {
      S.readyAnimStart = 0;
      cv.classList.remove('show');
      return;
    }
    cv.classList.add('show');
    const c2 = cv.getContext('2d');
    c2.clearRect(0, 0, cv.width, cv.height);
    drawReadyWave(c2, cv.width, cv.height, ms, false);
  }

  // ==================== CRISP AUTOMOTIVE SVG ICONS (MATCHING REAL HEADUNIT) ====================
  const ICONS = {
    headlight: (sz = 15) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h2a6 6 0 0 1 0 12H9a6 6 0 0 1 0-12z"/><path d="M3 9h3M2 12h4M3 15h3"/><text x="11.5" y="15" font-size="8.5" font-weight="800" fill="currentColor" stroke="none" text-anchor="middle">A</text></svg>`,
    rearFog: (sz = 15) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13 6h-2a6 6 0 0 0 0 12h2V6z"/><path d="M16 9h5M16 12h5M16 15h5"/><path d="M18.5 7.5c-1 2 1 3 0 5s1 3 0 4.5"/></svg>`,
    lock: (sz = 14) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
    unlock: (sz = 14) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 7.6-1.5"/></svg>`,
    bolt: (sz = 14) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>`,
    surround: (sz = 15) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="6" width="8" height="12" rx="3"/><path d="M5 9a8 8 0 0 0 0 6M19 9a8 8 0 0 1 0 6"/></svg>`,
    eye: (sz = 15) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.8"/></svg>`,
    gauge: (sz = 15) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5a8.5 8.5 0 1 1 15 0"/><path d="M12 14l4-4"/><circle cx="12" cy="14" r="1.4" fill="currentColor"/></svg>`,
    speaker: (sz = 14) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 3 9 3 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>`,
    pin: (sz = 14) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6-5.5-6-10a6 6 0 1 1 12 0c0 4.5-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>`,
    music: (sz = 14) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>`,
    shield: (sz = 14) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z"/><circle cx="12" cy="11" r="1.5" fill="currentColor"/></svg>`,
  };

  // ==================== 15.6" CENTER CONSOLE LIVE THEME RENDERER ====================
  function renderCenterTheme() {
    const vp = document.getElementById('centerViewport');
    const now = new Date();
    const hm = now.toTimeString().slice(0, 5);
    const weekDay = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
    const dateStr = `${now.getMonth() + 1}月${now.getDate()}日 週${weekDay}`;
    const track = TRACKS[S.trackIdx];
    const rangeKm = Math.round(S.soc * S.kmPerPct);
    const { cpu, ramFree } = computeCpuRam();

    const dPill = document.getElementById('swModeD');
    if (dPill) dPill.style.display = S.centerTheme === 'D' ? '' : 'none';
    document.querySelectorAll('#themeSwitcher .sw-mode').forEach(b => {
      b.classList.toggle('on', b.dataset.theme === S.centerTheme);
    });

    if (S.centerTheme === 'OEM') {
      vp.innerHTML = `
        <div class="theme-root" style="background:linear-gradient(180deg,#162030,#0c121c); justify-content:center; align-items:center; text-align:center; gap:14px;">
          <div style="font-size:15px; font-weight:800; color:#cbd5e1;">Luxgen n7 原廠桌面模式</div>
          <img src="assets/home_n7_car_front_34.jpg" style="width:82%; border-radius:12px; opacity:0.94;">
          <div style="font-size:11px; color:#94a3b8; max-width:270px; line-height:1.5;">
            切回原廠桌面仍具備<strong>防反鎖機制</strong>：<br>
            ① 按方向盤右側 <strong>★ 星星鍵</strong> · ② 點頂列 <strong>A / B / C</strong> 立即返回。
          </div>
          <button class="demo-btn active" id="oemBackBtn">← 立即返回 n7 Pro 客製中控</button>
        </div>`;
      vp.querySelector('#oemBackBtn').onclick = () => { S.centerTheme = 'A'; renderCenterTheme(); toast('已切回 n7 Pro 客製中控'); };
      return;
    }

    // FIXED 8 UNDER-CAR BUTTONS (頭燈, 後霧燈, 上鎖, 駕駛模式, 環景, 哨兵, 車內聲浪, 車外聲浪) — crisp SVG icons matching real screenshots!
    const driveColor = DRIVE_COLORS[S.driveMode];
    const driveClass = S.driveMode === 2 ? 'rose on' : S.driveMode === 0 ? 'mint on' : 'on';
    const buildRound8Html = () => `
      <div class="round-q-row">
        <button class="rq-btn ${S.lightMode > 0 ? 'on' : ''}" data-capsule="headlight"><div class="rq-circle">${ICONS.headlight(15)}</div><span>${LIGHT_NAMES[S.lightMode]}</span></button>
        <button class="rq-btn amber ${S.rearFog ? 'on' : ''}" data-act="rearFog"><div class="rq-circle">${ICONS.rearFog(15)}</div><span>後霧燈</span></button>
        <button class="rq-btn ${S.doorOpen || !S.doorLocked ? 'rose on' : 'mint on'}" data-act="lock"><div class="rq-circle">${S.doorLocked ? ICONS.lock(14) : ICONS.unlock(14)}</div><span>${S.doorOpen ? '門未關' : (S.doorLocked ? '已上鎖' : '未上鎖')}</span></button>
        <button class="rq-btn ${driveClass}" data-capsule="drive"><div class="rq-circle" style="border-color:${driveColor}; color:${driveColor};">${ICONS.bolt(14)}</div><span>${DRIVE_NAMES[S.driveMode]}</span></button>
        <button class="rq-btn ${S.surroundOpen ? 'on' : ''}" data-act="surround"><div class="rq-circle">${ICONS.surround(15)}</div><span>環景</span></button>
        <button class="rq-btn rose ${S.sentryOn ? 'on' : ''}" data-act="sentry"><div class="rq-circle">${ICONS.eye(15)}</div><span>哨兵</span></button>
        <button class="rq-btn rose ${S.engineCabin ? 'on' : ''}" data-act="engineCabin"><div class="rq-circle">${ICONS.gauge(15)}</div><span>車內聲浪</span></button>
        <button class="rq-btn amber ${S.engineAvas ? 'on' : ''}" data-act="engineAvas"><div class="rq-circle">${ICONS.speaker(14)}</div><span>車外聲浪</span></button>
      </div>`;

    const buildCompact8Html = () => `
      <div class="c-quick-grid">
        <button class="c-qbtn ${S.lightMode > 0 ? 'on' : ''}" data-capsule="headlight">${ICONS.headlight(12)} ${LIGHT_NAMES[S.lightMode]}</button>
        <button class="c-qbtn amber ${S.rearFog ? 'on' : ''}" data-act="rearFog">${ICONS.rearFog(12)} 後霧燈</button>
        <button class="c-qbtn ${S.doorOpen || !S.doorLocked ? 'rose on' : 'mint on'}" data-act="lock">${S.doorLocked ? ICONS.lock(11) : ICONS.unlock(11)} ${S.doorLocked ? '已上鎖' : '未上鎖'}</button>
        <button class="c-qbtn ${driveClass}" data-capsule="drive" style="border-color:${driveColor}; color:${driveColor};">${ICONS.bolt(11)} ${DRIVE_NAMES[S.driveMode]}</button>
        <button class="c-qbtn ${S.surroundOpen ? 'on' : ''}" data-act="surround">${ICONS.surround(12)} 環景</button>
        <button class="c-qbtn rose ${S.sentryOn ? 'on' : ''}" data-act="sentry">${ICONS.eye(12)} 哨兵</button>
        <button class="c-qbtn rose ${S.engineCabin ? 'on' : ''}" data-act="engineCabin">${ICONS.gauge(12)} 車內聲浪</button>
        <button class="c-qbtn amber ${S.engineAvas ? 'on' : ''}" data-act="engineAvas">${ICONS.speaker(11)} 車外聲浪</button>
      </div>`;

    const buildPill8Html = () => `
      <div class="q-grid-8">
        <button class="q-pill-btn ${S.lightMode > 0 ? 'on' : ''}" data-capsule="headlight">${LIGHT_NAMES[S.lightMode]}</button>
        <button class="q-pill-btn amber ${S.rearFog ? 'on' : ''}" data-act="rearFog">後霧燈</button>
        <button class="q-pill-btn ${S.doorOpen || !S.doorLocked ? 'rose on' : 'mint on'}" data-act="lock">${S.doorLocked ? '已上鎖' : '未上鎖'}</button>
        <button class="q-pill-btn on" data-capsule="drive" style="border-color:${driveColor}; color:${driveColor};">${DRIVE_NAMES[S.driveMode]}</button>
        <button class="q-pill-btn ${S.surroundOpen ? 'on' : ''}" data-act="surround">環景</button>
        <button class="q-pill-btn rose ${S.sentryOn ? 'on' : ''}" data-act="sentry">哨兵</button>
        <button class="q-pill-btn rose ${S.engineCabin ? 'on' : ''}" data-act="engineCabin">車內聲浪</button>
        <button class="q-pill-btn amber ${S.engineAvas ? 'on' : ''}" data-act="engineAvas">車外聲浪</button>
      </div>`;

    const curSec = Math.round(S.trackProg * 179);
    const curStr = `${String(Math.floor(curSec / 60)).padStart(2, '0')}:${String(curSec % 60).padStart(2, '0')}`;
    const buildMediaHtml = (barColor = '#fb7185', showApp = true) => `
      <div class="media-row">
        <div class="media-art">♪</div>
        <div class="media-info">
          ${showApp ? `<div class="m-app">♪ ${track.app}</div>` : ''}
          <div class="m-title">${track.title}</div>
          <div class="m-artist">${track.artist}</div>
        </div>
        <div class="media-ctrls">
          <button class="m-btn" data-act="prev">⏮</button>
          <button class="m-btn play-main" data-act="play">${S.playing ? '⏸' : '▶'}</button>
          <button class="m-btn" data-act="next">⏭</button>
        </div>
      </div>
      <div class="m-prog-row">
        <div class="m-prog-track"><div class="m-prog-fill" style="width:${Math.round(S.trackProg * 100)}%; background:${barColor};"></div></div>
        <span class="m-prog-time">${curStr} / ${track.dur}</span>
      </div>`;

    const dockItems = [
      { id: 'maps', bg: '#2c4c8c', svg: ICONS.pin(14), label: 'Maps Car', type: 'app' },
      { id: 'music', bg: '#9f2848', svg: ICONS.music(14), label: 'Apple Music', type: 'app' },
      { id: 'naviking', bg: '#246854', svg: ICONS.pin(14), label: '導航王 TM', type: 'app' },
      { id: 'aegis', bg: S.aegisRunning ? '#165a46' : '#1b304c', svg: ICONS.shield(14), label: S.aegisRunning ? '神盾運行' : '神盾未開', type: 'act', act: 'aegis' },
      { id: 'cabinSound', bg: S.engineCabin ? '#b91c1c' : '#1e5b4e', svg: ICONS.gauge(14), label: '車內聲浪', type: 'act', act: 'engineCabin' },
      { id: 'netflix', bg: '#7f2428', svg: '<span style="font-weight:900;font-size:13px;color:#f87171;">N</span>', label: 'Netflix', type: 'app' },
    ];
    const dockHtml = `
      <div class="dock-row">
        ${dockItems.map(d => `<div class="dock-tile" ${d.type === 'app' ? `data-app="${d.id}"` : `data-act="${d.act}"`}>
          <div class="di-box" style="background:${d.bg};">${d.svg}</div>
          <span class="dl">${d.label}</span>
        </div>`).join('')}
      </div>`;

    const glowColor = S.charging ? 'rgba(52,211,153,0.28)' :
                      S.centerTheme === 'D' ? `${driveColor}38` : 'transparent';

    // Exact original APK studio photos (edge RGB = #0A101C) + exact CenterCarLights.kt overlay!
    // Default `自動頭燈` (lightMode=3) = clean daytime studio car; `小燈` (1) lights DRL/taillight; `近燈` (2) lights full beams!
    const buildHeroCarHtml = (isRear, maxW, extraStyle = '') => {
      const pos = (S.lightMode === 1 || S.lightMode === 2) ? 1 : 0;   // 小燈 / 近燈：日行燈 & 尾燈
      const beam = S.lightMode === 2 ? 1 : 0;                         // 近燈：大燈光束 & 地面反光
      const fog = S.rearFog ? 1 : 0;                                  // 後霧燈
      const src = isRear ? 'assets/home_n7_car_rear_34.jpg?v=20270101' : 'assets/home_n7_car_front_34.jpg?v=20270101';
      const uid = isRear ? 'clRear' : 'clFront';

      const overSvg = isRear
        ? `<svg class="hero-car-lights-over" viewBox="0 0 1000 544" preserveAspectRatio="xMidYMid meet">
            <defs>
              <filter id="${uid}Blur"><feGaussianBlur stdDeviation="5"/></filter>
              <radialGradient id="${uid}FloorR" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ff2a24" stop-opacity="0.24"/><stop offset="60%" stop-color="#ff2a24" stop-opacity="0.08"/><stop offset="100%" stop-color="#ff2a24" stop-opacity="0"/></radialGradient>
              <radialGradient id="${uid}BeamR" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#e0f2ff" stop-opacity="0.34"/><stop offset="50%" stop-color="#a8dcff" stop-opacity="0.12"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></radialGradient>
              <radialGradient id="${uid}Peek" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.92"/><stop offset="35%" stop-color="#d8f0ff" stop-opacity="0.40"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></radialGradient>
              <radialGradient id="${uid}Fog" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fff0f2" stop-opacity="0.96"/><stop offset="34%" stop-color="#ff2235" stop-opacity="0.86"/><stop offset="100%" stop-color="#ff0018" stop-opacity="0"/></radialGradient>
            </defs>
            ${pos ? `
              <ellipse cx="790" cy="452" rx="165" ry="38" fill="url(#${uid}FloorR)"/>
              <path d="M622,217 L735,239 L912,206" fill="none" stroke="#ff2a24" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" filter="url(#${uid}Blur)" opacity="0.58"/>
              <path d="M622,217 L735,239 L912,206" fill="none" stroke="#ff4a44" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>
              <path d="M622,217 L735,239 L912,206" fill="none" stroke="#ffd8d8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.82"/>` : ''}
            ${beam ? `
              <ellipse cx="52" cy="256" rx="145" ry="44" transform="rotate(12 52 256)" fill="url(#${uid}BeamR)"/>
              <circle cx="157" cy="203" r="34" fill="url(#${uid}Peek)"/>` : ''}
            ${fog ? `<ellipse cx="758" cy="364" rx="48" ry="24" fill="url(#${uid}Fog)"/>` : ''}
          </svg>`
        : `<svg class="hero-car-lights-over" viewBox="0 0 1000 544" preserveAspectRatio="xMidYMid meet">
            <defs>
              <filter id="${uid}Blur"><feGaussianBlur stdDeviation="4.5"/></filter>
              <radialGradient id="${uid}FloorF" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#e0f2ff" stop-opacity="0.34"/><stop offset="55%" stop-color="#8cc8ff" stop-opacity="0.12"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></radialGradient>
              <radialGradient id="${uid}Lamp" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.98"/><stop offset="28%" stop-color="#d8f0ff" stop-opacity="0.62"/><stop offset="65%" stop-color="#78c4ff" stop-opacity="0.18"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></radialGradient>
            </defs>
            ${pos ? `
              <path d="M350,262 L492,229" fill="none" stroke="#90d4ff" stroke-width="9" stroke-linecap="round" filter="url(#${uid}Blur)" opacity="0.65"/>
              <path d="M350,262 L492,229" fill="none" stroke="#f0f9ff" stroke-width="3" stroke-linecap="round" opacity="0.92"/>
              <path d="M163,228 L200,240" fill="none" stroke="#90d4ff" stroke-width="8" stroke-linecap="round" filter="url(#${uid}Blur)" opacity="0.62"/>
              <path d="M163,228 L200,240" fill="none" stroke="#f0f9ff" stroke-width="2.6" stroke-linecap="round" opacity="0.88"/>` : ''}
            ${beam ? `
              <ellipse cx="110" cy="492" rx="220" ry="44" transform="rotate(-4 110 492)" fill="url(#${uid}FloorF)"/>
              <ellipse cx="330" cy="516" rx="240" ry="46" transform="rotate(-4 330 516)" fill="url(#${uid}FloorF)"/>
              <circle cx="177" cy="242" r="42" fill="url(#${uid}Lamp)"/>
              <circle cx="404" cy="250" r="48" fill="url(#${uid}Lamp)"/>
              <circle cx="441" cy="244" r="40" fill="url(#${uid}Lamp)"/>
              <ellipse cx="177" cy="242" rx="82" ry="3.5" fill="#e0f2ff" opacity="0.45" filter="url(#${uid}Blur)"/>
              <ellipse cx="418" cy="248" rx="96" ry="4" fill="#e0f2ff" opacity="0.52" filter="url(#${uid}Blur)"/>` : ''}
          </svg>`;

      return `<div class="hero-car-box" style="max-width:${maxW}px; ${extraStyle}"><img class="car-base car-photo" src="${src}" alt="Luxgen n7">${overSvg}</div>`;
    };

    const fanPct = Math.round((S.fan / 9) * 100);

    if (S.centerTheme === 'A') {
      vp.innerHTML = `
        <div class="theme-root" style="background:#0a101c;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start;">
            <div>
              <div style="font-size:35px; font-weight:300; line-height:0.95; letter-spacing:-0.02em; color:#f8fafc;">${hm}</div>
              <div style="font-size:9.5px; color:#94a3b8; margin-top:3px;">${dateStr}</div>
            </div>
            <div style="text-align:right; margin-top:1px;">
              <div style="font-size:20px; font-weight:800; line-height:1.1;">24.5°C</div>
              <div style="font-size:8.5px; color:#64748b; margin-top:1px;">車外即時溫度</div>
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-top:-2px;">
            <div style="flex:1;">
              <div style="font-size:26px; font-weight:800; line-height:1;">${rangeKm} <span style="font-size:11px; font-weight:500; color:#94a3b8;">km</span></div>
              <div style="width:102px; height:4px; background:#1e293b; border-radius:99px; margin:5px 0 4px; overflow:hidden;"><div style="width:${S.soc}%; height:100%; background:${S.charging ? '#34d399' : '#52a8e8'};"></div></div>
              <div style="font-size:8px; color:${S.charging ? '#34d399' : '#94a3b8'}; line-height:1.4;">
                ${S.charging ? '⚡ 充電中 +10.8 kW · 預計 18:10' : `電量 ${S.soc}% · +0.2 kW`}<br>
                總里程 ${S.odo.toLocaleString()} km
              </div>
            </div>
            <div style="display:flex; flex-direction:column; align-items:flex-end; gap:2.5px;">
              <span class="status-pill ${S.doorLocked ? '' : 'warn'}" data-act="lock">● ${S.doorLocked ? '已上鎖' : '未上鎖'}</span>
              <span class="status-pill ${S.doorOpen ? 'warn' : ''}" data-act="door">● ${S.doorOpen ? '車門未關' : '車門全閉'}</span>
              <span class="status-pill sky">● ${S.gear} 檔</span>
              <span class="status-pill">● 胎壓正常</span>
              <span class="status-pill" data-act="gt6Probe" title="點擊重新探測 GT6">● GT6 ${S.gt6Status}</span>
            </div>
          </div>
          <div class="hero-car-stage" style="min-height:142px; margin:-10px -8px -6px;">
            ${S.charging ? `<div class="hero-car-glow" style="background:radial-gradient(ellipse at 50% 68%, ${glowColor}, transparent 68%);"></div>` : ''}
            ${buildHeroCarHtml(true, 336)}
          </div>
          ${buildRound8Html()}
          <div class="glass" style="padding:6px 8px;">${buildMediaHtml('#fb7185', true)}${dockHtml}</div>
          <div style="display:grid; grid-template-columns:1.06fr 0.94fr; gap:6px;">
            <div class="glass" style="display:flex; flex-direction:column; justify-content:space-between; gap:5px; padding:6px 7px;">
              <div style="display:flex; justify-content:space-around; text-align:center;">
                <div><div style="font-size:16px; font-weight:800;">${S.tempL.toFixed(1)}°</div><div style="display:flex; gap:3px; margin-top:2px;"><button class="hvac-step" data-ht="l-">-</button><button class="hvac-step" data-ht="l+">+</button></div></div>
                <div><div style="font-size:16px; font-weight:800;">${S.tempR.toFixed(1)}°</div><div style="display:flex; gap:3px; margin-top:2px;"><button class="hvac-step" data-ht="r-">-</button><button class="hvac-step" data-ht="r+">+</button></div></div>
              </div>
              <div style="display:flex; gap:2.5px;">
                <button class="hvac-pill ${S.auto ? 'on' : ''}" data-hp="auto">AUTO</button>
                <button class="hvac-pill ${S.ac ? 'on' : ''}" data-hp="ac">A/C</button>
                <button class="hvac-pill ${S.recirc ? 'on' : ''}" data-hp="recirc">${S.recirc ? '內循環' : '外循環'}</button>
                <button class="hvac-pill ${S.sync ? 'on' : ''}" data-hp="sync">同步</button>
              </div>
              <div style="display:flex; align-items:center; gap:6px; font-size:8px; color:#94a3b8;">
                <span class="fan-lbl">風量 ${S.fan}</span>
                <input type="range" class="n7-slider" min="0" max="9" value="${S.fan}" data-act="fan" style="flex:1; --pct:${fanPct}%;">
              </div>
            </div>
            <div class="glass" style="display:flex; flex-direction:column; justify-content:space-between; padding:6px 7px;">
              <div style="display:flex; align-items:center; justify-content:space-between; flex:1;">
                <div style="display:flex; flex-direction:column; gap:8px; text-align:left;">
                  <div><div style="font-size:10px; font-weight:800; color:#f8fafc;">41 psi</div><div style="font-size:7px; color:#64748b;">27°C</div></div>
                  <div><div style="font-size:10px; font-weight:800; color:#f8fafc;">42 psi</div><div style="font-size:7px; color:#64748b;">27°C</div></div>
                </div>
                <img src="assets/cluster_n7_car_top_cutout.png" style="height:64px;">
                <div style="display:flex; flex-direction:column; gap:8px; text-align:right;">
                  <div><div style="font-size:10px; font-weight:800; color:#f8fafc;">42 psi</div><div style="font-size:7px; color:#64748b;">30°C</div></div>
                  <div><div style="font-size:10px; font-weight:800; color:#f8fafc;">42 psi</div><div style="font-size:7px; color:#64748b;">26°C</div></div>
                </div>
              </div>
              <div style="text-align:center; font-size:7.5px; color:#34d399; font-weight:700; margin-top:1px;">四輪胎壓監測 · 正常</div>
            </div>
          </div>
        </div>`;
    } else if (S.centerTheme === 'B') {
      const h1 = hm[0], h2 = hm[1], m1 = hm[3], m2 = hm[4];
      const socDeg = -130 + (S.soc / 100) * 260;
      const tabContent = S.styleBTab === 0
        ? `<div style="font-size:8.5px; font-weight:800; margin-top:4px; white-space:nowrap;">前輪 41 / 42 psi</div><div style="font-size:8px; color:#94a3b8; white-space:nowrap;">後輪 42 / 42 psi</div><div style="font-size:7.5px; color:#34d399; margin-top:2px;">四輪胎壓正常</div>`
        : S.styleBTab === 1
        ? `<div style="font-size:8.5px; font-weight:800; margin-top:4px; white-space:nowrap;">${S.charging ? '充入 +10.8 kW' : '即時 +14.2 kW'}</div><div style="font-size:8px; color:#94a3b8;">高壓電池 386 V</div><div style="font-size:7.5px; color:#7dd3fc; margin-top:2px;">總里程 ${S.odo.toLocaleString()}</div>`
        : `<div style="font-size:8.5px; font-weight:800; margin-top:4px; white-space:nowrap;">RAM ${ramFree}G 可用</div><div style="font-size:7.5px; color:#94a3b8; margin-top:2px; white-space:nowrap;">CPU ${cpu}% · 車機 48°C</div><div style="font-size:7.5px; color:#64748b; margin-top:2px; white-space:nowrap;">GT6 在線 · ${S.sentryOn ? '哨兵開' : '待命'}</div>`;
      vp.innerHTML = `
        <div class="theme-root" style="background:#0a101c;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start;">
            <div>
              <div style="font-size:20px; font-weight:800; line-height:1.1;">Hello, 車主</div>
              <span style="display:inline-block; margin-top:3px; font-size:8px; background:#142032; border:1px solid rgba(82,168,232,0.35); color:#7dd3fc; padding:1.5px 7px; border-radius:6px; font-weight:700;">LUXGEN n7 Pro</span>
            </div>
            <div style="text-align:right;">
              <div style="font-size:9.5px; font-weight:800; background:#141e2e; border:1px solid rgba(148,163,184,0.18); padding:2.5px 9px; border-radius:99px; display:inline-block;">${S.soc}% · ${S.gear} 檔</div>
              <div style="display:flex; gap:3px; margin-top:4px; justify-content:flex-end;">
                <span class="status-pill ${S.sentryOn ? 'warn' : ''}" data-act="sentry" style="padding:1.5px 5.5px; font-size:7.5px; background:#141d2a; color:#cbd5e1; border-color:rgba(148,163,184,0.22);">● 哨兵</span>
                <span class="status-pill sky" data-act="cycleCluster" style="padding:1.5px 5.5px; font-size:7.5px;">◎ 儀表</span>
                <span class="status-pill ${S.engineCabin || S.engineAvas ? 'warn' : ''}" data-act="engineToggle" style="padding:1.5px 5.5px; font-size:7.5px; background:#141d2a; color:#cbd5e1; border-color:rgba(148,163,184,0.22);">♪ 聲浪</span>
              </div>
            </div>
          </div>
          <div class="hero-car-stage" style="min-height:152px; margin:-4px -8px;">
            ${S.charging ? `<div class="hero-car-glow" style="background:radial-gradient(ellipse at 50% 68%, ${glowColor}, transparent 68%);"></div>` : ''}
            ${buildHeroCarHtml(false, 338)}
          </div>
          ${buildRound8Html()}
          <div style="display:grid; grid-template-columns:0.96fr 1.04fr; gap:6px;">
            <div class="glass" style="display:flex; flex-direction:column; justify-content:space-between; padding:9px 8px;">
              <div style="display:flex; justify-content:center; align-items:center; gap:3px;">
                <span class="flip-tile">${h1}</span>
                <span class="flip-tile">${h2}</span>
                <span style="color:#64748b; font-size:18px; font-weight:800; padding:0 1px;">:</span>
                <span class="flip-tile">${m1}</span>
                <span class="flip-tile">${m2}</span>
              </div>
              <div style="margin-top:8px;">
                <div style="font-size:8.5px; color:#94a3b8;">${dateStr}</div>
                <div style="font-size:17px; font-weight:800; margin-top:2px;">車外 24.5°C</div>
                <div style="font-size:7.5px; color:#64748b; margin-top:2px;">即時車外溫度 · 儀表同步</div>
              </div>
            </div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              <div class="glass" style="padding:7px 8px;">${buildMediaHtml('#fb7185', false)}</div>
              <div class="glass" style="padding:8px 9px; display:flex; justify-content:space-between; align-items:center; flex:1;">
                <div>
                  <div style="font-size:19px; font-weight:800; line-height:1;">${S.soc}%</div>
                  <div style="font-size:10px; color:#52a8e8; font-weight:800; margin-top:3px;">${rangeKm} km</div>
                  <div style="font-size:7.5px; color:#64748b; margin-top:3px; line-height:1.35;">預估續航 · 1% = ${S.kmPerPct.toFixed(1)} km<br>總里程 ${S.odo.toLocaleString()} km</div>
                </div>
                <svg width="52" height="44" viewBox="0 0 64 54">
                  <path d="M12,44 A24,24 0 1,1 52,44" fill="none" stroke="#1e293b" stroke-width="6" stroke-linecap="round"/>
                  <path d="M12,44 A24,24 0 1,1 52,44" fill="none" stroke="#52a8e8" stroke-width="6" stroke-linecap="round" stroke-dasharray="${Math.round(115 * S.soc / 100)} 120"/>
                  <g transform="translate(32,32) rotate(${socDeg})">
                    <line x1="0" y1="2" x2="0" y2="-16" stroke="#f8fafc" stroke-width="2.2" stroke-linecap="round"/>
                  </g>
                  <circle cx="32" cy="32" r="3" fill="#f8fafc"/>
                </svg>
              </div>
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1.02fr 0.98fr; gap:6px;">
            <div class="glass" style="padding:7px; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div style="display:flex; gap:2px;">
                  ${['胎壓', '能耗', '系統'].map((t, i) => `<button class="hvac-pill ${S.styleBTab === i ? 'on' : ''}" data-btab="${i}" style="font-size:7.5px; padding:2.5px 2px;">${t}</button>`).join('')}
                </div>
                ${tabContent}
              </div>
              <button class="demo-btn" data-act="freeRam" style="font-size:8.5px; padding:4px; margin-top:5px; width:100%; background:#1b2c44; border-color:rgba(82,168,232,0.4); color:#cbd5e1;">釋放記憶體</button>
            </div>
            <div class="glass" style="padding:7px; display:flex; flex-direction:column; justify-content:space-between;">
              <div style="display:flex; gap:2px;">
                <button class="hvac-pill ${S.sync ? 'on' : ''}" data-hp="sync" style="font-size:7px; padding:2.5px 1px;">同步</button>
                <button class="hvac-pill ${S.auto ? 'on' : ''}" data-hp="auto" style="font-size:7px; padding:2.5px 1px;">Auto</button>
                <button class="hvac-pill ${S.ac ? 'on' : ''}" data-hp="ac" style="font-size:7px; padding:2.5px 1px;">A/C</button>
                <button class="hvac-pill ${S.recirc ? 'on' : ''}" data-hp="recirc" style="font-size:7px; padding:2.5px 1px;">內循環</button>
              </div>
              <div style="display:flex; align-items:center; justify-content:space-between; margin:6px 0;">
                <button class="hvac-step" data-ht="l-" style="width:22px;">-</button>
                <strong style="font-size:17px;">${S.tempL.toFixed(1)}°</strong>
                <button class="hvac-step" data-ht="l+" style="width:22px;">+</button>
              </div>
              <div style="display:flex; align-items:center; gap:5px; font-size:7.5px; color:#94a3b8;">
                <span class="fan-lbl" style="white-space:nowrap;">風 ${S.fan}</span>
                <input type="range" class="n7-slider" min="0" max="9" value="${S.fan}" data-act="fan" style="flex:1; --pct:${fanPct}%;">
              </div>
            </div>
            <div class="glass" style="padding:6px; display:flex; flex-direction:column; gap:5px; justify-content:space-between;">
              <button class="c-qbtn" data-app="maps" style="justify-content:flex-start; padding:6px 7px;">${ICONS.pin(12)} Maps Car</button>
              <button class="c-qbtn" data-app="music" style="justify-content:flex-start; padding:6px 7px;">${ICONS.music(12)} Apple Music</button>
              <button class="c-qbtn ${S.sentryOn ? 'rose on' : ''}" data-act="sentry" style="justify-content:flex-start; padding:6px 7px;">${ICONS.eye(12)} 哨兵：${S.sentryOn ? '偵測中' : '待機'}</button>
            </div>
          </div>
        </div>`;
    } else if (S.centerTheme === 'C') {
      vp.innerHTML = `
        <div class="theme-root" style="padding:0; gap:0; background:#0a101c;">
          <div style="position:relative; flex:0.52; background:#162238; overflow:hidden;">
            <svg viewBox="0 0 360 320" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" style="display:block;">
              <rect width="360" height="320" fill="#17243b"/>
              <!-- Dense authentic dark-blue Google Maps city grid & green parks -->
              <g fill="#1c3932" opacity="0.72">
                <polygon points="118,54 156,50 162,74 122,78"/><polygon points="200,196 226,192 230,224 202,226"/>
                <polygon points="16,232 60,224 66,256 20,262"/>
              </g>
              <g fill="#1f2f4c">
                <rect x="14" y="34" width="38" height="24" rx="2"/><rect x="62" y="28" width="46" height="26" rx="2"/>
                <rect x="172" y="36" width="42" height="24" rx="2"/><rect x="228" y="30" width="48" height="28" rx="2"/>
                <rect x="288" y="40" width="52" height="26" rx="2"/><rect x="24" y="88" width="50" height="28" rx="2"/>
                <rect x="92" y="92" width="56" height="24" rx="2"/><rect x="168" y="84" width="44" height="30" rx="2"/>
                <rect x="262" y="96" width="58" height="28" rx="2"/><rect x="22" y="182" width="52" height="28" rx="2"/>
                <rect x="94" y="196" width="54" height="30" rx="2"/><rect x="158" y="220" width="40" height="28" rx="2"/>
                <rect x="272" y="218" width="58" height="34" rx="2"/>
              </g>
              <g stroke="#25385a" stroke-width="1.5">
                <path d="M0,48 L360,64"/><path d="M0,84 L360,96"/><path d="M0,124 L360,138"/>
                <path d="M0,208 L360,192"/><path d="M0,248 L360,242"/>
                <path d="M48,0 L66,320"/><path d="M108,0 L124,320"/><path d="M168,0 L182,320"/>
                <path d="M276,0 L256,320"/><path d="M326,0 L312,320"/>
              </g>
              <!-- Elevated Highway 1 & 10 with dual-carriageway interchange ramps -->
              <path d="M0,156 Q175,180 360,214" fill="none" stroke="#0d1b2c" stroke-width="12"/>
              <path d="M0,156 Q175,180 360,214" fill="none" stroke="#3c7aa6" stroke-width="7"/>
              <path d="M214,0 Q232,145 262,320" fill="none" stroke="#0d1b2c" stroke-width="11"/>
              <path d="M214,0 Q232,145 262,320" fill="none" stroke="#3e7fae" stroke-width="6.5"/>
              <path d="M174,174 Q228,162 240,224" fill="none" stroke="#3c7aa6" stroke-width="3.2"/>
              <path d="M102,168 L228,188" stroke="#22c55e" stroke-width="3.2" stroke-linecap="round"/>
              <!-- Green Freeway 1 Shield & Blue Route 10 Shield -->
              <g transform="translate(182,169)">
                <rect x="-10" y="-9" width="20" height="18" rx="5" fill="#15803d" stroke="#bbf7d0" stroke-width="1.2"/>
                <text x="0" y="3.5" fill="#fff" font-size="9" font-weight="800" text-anchor="middle">1</text>
              </g>
              <g transform="translate(248,242)">
                <rect x="-10" y="-9" width="20" height="18" rx="4" fill="#1d4ed8" stroke="#bfdbfe" stroke-width="1.2"/>
                <text x="0" y="3.5" fill="#fff" font-size="8.5" font-weight="800" text-anchor="middle">10</text>
              </g>
              <!-- Street name labels -->
              <g fill="#94a3b8" font-size="7.5" font-weight="600">
                <text x="78" y="79">台灣大道三段</text><text x="256" y="132">市政北七路</text>
                <text x="22" y="150">國道一號</text><text x="272" y="210">文心路二段</text>
                <text x="114" y="120">秋紅谷公園</text>
              </g>
              <!-- Iconic Google Maps Blue Oval Navigation Puck + Street Pill -->
              <ellipse cx="182" cy="264" rx="22" ry="15" fill="rgba(59,130,246,0.34)"/>
              <ellipse cx="182" cy="264" rx="14" ry="10" fill="#60a5fa"/>
              <polygon points="182,256 190,269 182,266 174,269" fill="#ffffff"/>
              <rect x="148" y="282" width="68" height="16" rx="8" fill="#1d4ed8" stroke="#93c5fd" stroke-width="1"/>
              <text x="182" y="293" fill="#fff" font-size="8.5" font-weight="700" text-anchor="middle">台灣大道三段</text>
            </svg>
            <!-- Top-Left Google Maps Search Pill -->
            <div style="position:absolute; top:8px; left:38px; width:136px; background:rgba(15,23,42,0.92); border:1px solid rgba(148,163,184,0.28); border-radius:99px; padding:4px 10px; display:flex; align-items:center; justify-content:space-between; font-size:10px; color:#e2e8f0; cursor:pointer;" data-app="maps">
              <span><span style="color:#4285f4;font-weight:900;">●</span> 搜尋</span><span style="color:#94a3b8;">⌄</span>
            </div>
            <!-- Left Vertical Circular Map Controls -->
            <div style="position:absolute; top:8px; left:8px; display:flex; flex-direction:column; gap:5px;">
              ${['⚙', '🔊', '🧭', '🗺'].map(ic => `<button data-app="maps" style="width:24px; height:24px; border-radius:50%; background:rgba(15,23,42,0.88); border:1px solid rgba(148,163,184,0.28); color:#e2e8f0; font-size:10px; cursor:pointer;">${ic}</button>`).join('')}
            </div>
            <!-- Right Translucent 5-Icon Vertical Dock -->
            <div style="position:absolute; top:8px; right:8px; background:rgba(15,23,42,0.86); border:1px solid rgba(148,163,184,0.25); border-radius:14px; padding:4px; display:flex; flex-direction:column; gap:4px;">
              ${dockItems.slice(0, 5).map(d => `<button ${d.type === 'app' ? `data-app="${d.id}"` : `data-act="${d.act}"`} title="${d.label}" style="width:25px; height:25px; border-radius:8px; background:${d.bg}; border:none; color:#fff; cursor:pointer; display:flex; align-items:center; justify-content:center;">${d.svg}</button>`).join('')}
            </div>
            <!-- Bottom-Left + & Expand Maps Car Pill -->
            <div style="position:absolute; left:8px; bottom:8px; display:flex; flex-direction:column; align-items:flex-start; gap:4px;">
              <button data-app="maps" style="width:24px; height:24px; border-radius:6px; background:rgba(15,23,42,0.9); border:1px solid rgba(148,163,184,0.28); color:#e2e8f0; font-size:13px; font-weight:700; cursor:pointer;">+</button>
              <button data-app="maps" style="background:rgba(15,23,42,0.92); border:1px solid rgba(148,163,184,0.28); border-radius:8px; padding:3.5px 9px; font-size:8.5px; color:#e2e8f0; font-weight:700; cursor:pointer;">🔍 展開完整 Maps Car</button>
            </div>
            <!-- Bottom-Right Speed Limit Sign & Google Maps Watermark -->
            <div style="position:absolute; right:8px; bottom:8px; display:flex; flex-direction:column; align-items:flex-end; gap:3px;">
              <div style="width:26px; height:26px; border-radius:50%; background:#fff; border:3px solid #dc2626; color:#0f172a; font-size:10px; font-weight:900; display:flex; align-items:center; justify-content:center;">40</div>
              <span style="font-size:9px; font-weight:700; color:rgba(248,250,252,0.85); text-shadow:0 1px 3px #000;">Google Maps</span>
            </div>
          </div>

          <!-- Bottom Cockpit Sheet -->
          <div style="flex:0.48; background:#0a101c; border-top:1px solid rgba(148,163,184,0.2); padding:7px 9px 6px; display:flex; flex-direction:column; justify-content:space-between; gap:6px;">
            <div style="display:grid; grid-template-columns:0.86fr 1.14fr; gap:6px; align-items:stretch;">
              <div class="glass" style="display:flex; align-items:center; gap:7px; padding:6px 7px;">
                <img src="assets/cluster_n7_car_top_cutout.png" style="height:56px;">
                <div style="min-width:0;">
                  <div style="height:3.5px; width:56px; background:#1e293b; border-radius:99px; margin-bottom:5px; overflow:hidden;"><div style="width:${S.soc}%; height:100%; background:#34d399;"></div></div>
                  <div style="font-size:11.5px; font-weight:800;">${S.soc}% · ${rangeKm} km</div>
                  <div style="font-size:7.5px; color:#94a3b8; margin-top:2px;">41/42/42/42 psi</div>
                  <div style="font-size:7.5px; color:#64748b; margin-top:1px;">總里程 ${S.odo.toLocaleString()} km</div>
                </div>
              </div>
              ${buildCompact8Html()}
            </div>
            <div class="glass" style="padding:7px 9px;">${buildMediaHtml('#52a8e8', false)}</div>
            <div class="glass" style="padding:10px 9px; flex:1; display:flex; align-items:center; justify-content:space-between; gap:8px;">
              <div style="text-align:center;">
                <div style="font-size:19px; font-weight:800;">${S.tempL.toFixed(1)}°</div>
                <div style="display:flex; gap:4px; margin-top:5px;"><button class="hvac-step" data-ht="l-" style="width:24px;">-</button><button class="hvac-step" data-ht="l+" style="width:24px;">+</button></div>
              </div>
              <div style="flex:1; display:flex; flex-direction:column; gap:8px;">
                <div style="display:flex; gap:4px;">
                  <button class="hvac-pill ${S.auto ? 'on' : ''}" data-hp="auto">Auto</button>
                  <button class="hvac-pill ${S.ac ? 'on' : ''}" data-hp="ac">A/C</button>
                  <button class="hvac-pill ${S.recirc ? 'on' : ''}" data-hp="recirc">${S.recirc ? '內循環' : '外循環'}</button>
                </div>
                <div style="display:flex; align-items:center; gap:6px; font-size:8.5px; color:#94a3b8;">
                  <span class="fan-lbl">風量 ${S.fan}</span>
                  <input type="range" class="n7-slider" min="0" max="9" value="${S.fan}" data-act="fan" style="flex:1; --pct:${fanPct}%;">
                </div>
              </div>
              <div style="text-align:center;">
                <div style="font-size:19px; font-weight:800;">${S.tempR.toFixed(1)}°</div>
                <div style="display:flex; gap:4px; margin-top:5px;"><button class="hvac-step" data-ht="r-" style="width:24px;">-</button><button class="hvac-step" data-ht="r+" style="width:24px;">+</button></div>
              </div>
            </div>
          </div>
        </div>`;
    } else {
      // STYLE D: 賽博跑格座艙（1:1 還原 CenterHomeOverlayController.kt buildStyleD！）
      const dCol = DRIVE_COLORS[S.driveMode];
      const sp = window.N7Audio.SUPERCAR_PRESETS[S.supercarIdx];
      vp.innerHTML = `
        <div class="theme-root" style="background:#0a101c;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <div style="font-size:12px; font-weight:900; letter-spacing:0.14em; color:#f8fafc;">LUXGEN n7 PRO</div>
              <div style="font-size:8px; color:#64748b;">總里程 ${S.odo.toLocaleString()} km · ${sp.name.split('（')[0]}</div>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <button class="tb-btn" data-act="demo9s" style="background:rgba(239,68,68,0.22); border-color:#ef4444; color:#fecaca; font-size:8px;">▶ 9秒換檔</button>
              <span style="font-size:10px; font-weight:700; color:#cbd5e1;">${hm} · 24.5°C</span>
            </div>
          </div>
          <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:6px;">
            ${DRIVE_NAMES.map((n, i) => `<button data-dmode="${i}" style="padding:5.5px; border-radius:8px; font-size:10.5px; font-weight:800; cursor:pointer; background:${S.driveMode === i ? DRIVE_COLORS[i] + '38' : '#131b28'}; border:1.4px solid ${S.driveMode === i ? DRIVE_COLORS[i] : 'rgba(100,116,139,0.28)'}; color:${S.driveMode === i ? '#fff' : '#94a3b8'};">${n}</button>`).join('')}
          </div>
          <div class="hero-car-stage" style="min-height:164px; margin:-4px -8px;">
            <div style="position:absolute; left:10px; top:4px; width:72px; height:72px; border-radius:50%; border:3.5px solid #38bdf8; background:rgba(10,16,28,0.82); box-shadow:0 0 18px rgba(56,189,248,0.25); display:flex; flex-direction:column; align-items:center; justify-content:center; z-index:4;">
              <strong style="font-size:14px;">${S.soc}%</strong><span style="font-size:8px; color:#7dd3fc;">${rangeKm} km</span>
            </div>
            <div style="position:absolute; right:10px; top:4px; width:72px; height:72px; border-radius:50%; border:3.5px solid ${dCol}; background:rgba(10,16,28,0.82); box-shadow:0 0 18px ${dCol}44; display:flex; flex-direction:column; align-items:center; justify-content:center; z-index:4;">
              <strong style="font-size:13px;">48°C</strong><span style="font-size:7.5px; color:#fda4af;">${S.sentryOn ? '哨兵開' : '待命'}</span>
            </div>
            ${buildHeroCarHtml(false, 316, 'margin-top:26px;')}
          </div>
          ${buildPill8Html()}
          <div class="glass" style="border-color:${dCol}66; padding:6px 8px;">${buildMediaHtml('#ef4444', true)}${dockHtml}</div>
          <div style="display:grid; grid-template-columns:1.18fr 0.82fr; gap:6px;">
            <div class="glass" style="border-color:rgba(56,189,248,0.42); display:flex; align-items:center; justify-content:space-around; padding:6px 4px;">
              <div style="text-align:center;"><div style="width:50px; height:50px; border-radius:50%; border:3px solid #38bdf8; display:flex; flex-direction:column; align-items:center; justify-content:center; cursor:pointer;" data-ht="l+"><span style="font-size:6px; color:#94a3b8;">DRIVER</span><strong style="font-size:11.5px;">${S.tempL.toFixed(1)}°</strong></div></div>
              <div style="display:flex; flex-direction:column; align-items:center; gap:2.5px;">
                <button class="hvac-step" data-act="fanUp" style="width:24px; height:17px;">+</button>
                <span style="font-size:8.5px; color:#7dd3fc; font-weight:800;">風 ${S.fan}</span>
                <button class="hvac-step" data-act="fanDn" style="width:24px; height:17px;">-</button>
                <button class="hvac-pill ${S.recirc ? 'on' : ''}" data-hp="recirc" style="font-size:7px; padding:1.5px 5px; margin-top:1px;">內循環</button>
              </div>
              <div style="text-align:center;"><div style="width:50px; height:50px; border-radius:50%; border:3px solid #38bdf8; display:flex; flex-direction:column; align-items:center; justify-content:center; cursor:pointer;" data-ht="r+"><span style="font-size:6px; color:#94a3b8;">PASS</span><strong style="font-size:11.5px;">${S.tempR.toFixed(1)}°</strong></div></div>
            </div>
            <div class="glass" style="border-color:rgba(56,189,248,0.42); display:flex; align-items:center; justify-content:space-around; padding:6px 4px;">
              <div style="font-size:9px; color:#38bdf8; font-weight:800; line-height:2.4;">41<br>42</div>
              <img src="assets/cluster_n7_car_top_cutout.png" style="height:64px;">
              <div style="font-size:9px; color:#38bdf8; font-weight:800; line-height:2.4;">42<br>42</div>
            </div>
          </div>
        </div>`;
    }
    bindCenterViewportEvents();
  }

  function bindCenterViewportEvents() {
    const vp = document.getElementById('centerViewport');
    vp.querySelectorAll('[data-capsule]').forEach(el => {
      el.onclick = (e) => {
        e.stopPropagation();
        openCapsuleMenu(el.dataset.capsule, el);
      };
    });
    vp.querySelectorAll('[data-act]').forEach(el => {
      const act = el.dataset.act;
      if (act === 'fan') {
        el.oninput = () => {
          S.fan = Number(el.value);
          el.style.setProperty('--pct', `${Math.round((S.fan / 9) * 100)}%`);
          const lbl = el.parentElement && el.parentElement.querySelector('.fan-lbl');
          if (lbl) lbl.textContent = lbl.textContent.includes('風量') ? `風量 ${S.fan}` : `風 ${S.fan}`;
          updateBottomBar();
        };
        return;
      }
      el.onclick = () => runAction(act);
    });
    vp.querySelectorAll('[data-ht]').forEach(el => {
      el.onclick = () => {
        const k = el.dataset.ht;
        if (k === 'l+') S.tempL = Math.min(32, S.tempL + 0.5);
        if (k === 'l-') S.tempL = Math.max(16, S.tempL - 0.5);
        if (k === 'r+') S.tempR = Math.min(32, S.tempR + 0.5);
        if (k === 'r-') S.tempR = Math.max(16, S.tempR - 0.5);
        if (S.sync) {
          if (k === 'l+' || k === 'l-') S.tempR = S.tempL;
          else S.tempL = S.tempR;
        }
        updateBottomBar(); renderCenterTheme();
      };
    });
    vp.querySelectorAll('[data-hp]').forEach(el => {
      el.onclick = () => {
        const k = el.dataset.hp;
        S[k] = !S[k];
        if (k === 'sync' && S.sync) S.tempR = S.tempL;
        updateBottomBar(); renderCenterTheme();
      };
    });
    vp.querySelectorAll('[data-btab]').forEach(el => {
      el.onclick = () => { S.styleBTab = Number(el.dataset.btab); renderCenterTheme(); };
    });
    vp.querySelectorAll('[data-dmode]').forEach(el => {
      el.onclick = () => {
        S.driveMode = Number(el.dataset.dmode);
        toast(`駕駛模式切換為：${DRIVE_NAMES[S.driveMode]}`);
        renderCenterTheme();
      };
    });
    vp.querySelectorAll('[data-app]').forEach(el => {
      el.onclick = () => openFloatingApp(el.dataset.app);
    });
    // Allow horizontal wheel scrolling on single-row A/B quick buttons
    vp.querySelectorAll('.round-q-row').forEach(row => {
      row.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          row.scrollLeft += e.deltaY;
          e.preventDefault();
        }
      }, { passive: false });
    });
  }

  // ==================== UPWARD-EXPANDING CAPSULE MENU (CenterCapsuleMenu.kt!) ====================
  let capsuleTimer = null;
  function closeCapsuleMenu() {
    clearTimeout(capsuleTimer);
    document.getElementById('capsuleScrim').classList.remove('show');
  }

  function openCapsuleMenu(kind, anchorEl) {
    const scrim = document.getElementById('capsuleScrim');
    const pill = document.getElementById('capsulePill');
    const screen = document.getElementById('centerScreen');
    const sRect = screen.getBoundingClientRect();
    const aRect = anchorEl.getBoundingClientRect();

    const choices = kind === 'headlight'
      ? [
          { icon: 'A', label: '自動', val: 3, color: '#38bdf8', sel: S.lightMode === 3 },
          { icon: '☀', label: '小燈', val: 1, color: '#34d399', sel: S.lightMode === 1 },
          { icon: '☼', label: '近燈', val: 2, color: '#60a5fa', sel: S.lightMode === 2 },
          { icon: '✕', label: '關閉', val: 0, color: '#94a3b8', sel: S.lightMode === 0 },
        ]
      : [
          { icon: 'E', label: 'ECO', val: 0, color: '#10b981', sel: S.driveMode === 0 },
          { icon: 'N', label: 'Normal', val: 1, color: '#38bdf8', sel: S.driveMode === 1 },
          { icon: 'S', label: 'Sport', val: 2, color: '#ef4444', sel: S.driveMode === 2 },
        ];

    pill.innerHTML = choices.map(c => `
      <button class="cap-circle ${c.sel ? 'sel' : ''}" data-cval="${c.val}"
        style="${c.sel ? `background:${c.color}38; border-color:${c.color};` : ''}">
        <span class="ci" style="color:${c.sel ? c.color : '#cbd5e1'}">${c.icon}</span>
        <span class="cl">${c.label}</span>
      </button>`).join('');

    const pillW = 62;
    const pillH = 12 + choices.length * 48 + (choices.length - 1) * 6;
    const cx = aRect.left - sRect.left + aRect.width / 2;
    const cy = aRect.top - sRect.top + aRect.height / 2;
    const left = Math.max(8, Math.min(sRect.width - pillW - 8, cx - pillW / 2));
    const top = Math.max(36, Math.min(sRect.height - 64 - pillH, cy + 28 - pillH));

    pill.style.left = `${Math.round(left)}px`;
    pill.style.top = `${Math.round(top)}px`;
    // Retrigger rise animation cleanly
    pill.style.animation = 'none';
    void pill.offsetWidth;
    pill.style.animation = '';

    scrim.classList.add('show');
    clearTimeout(capsuleTimer);
    capsuleTimer = setTimeout(closeCapsuleMenu, 5000);

    pill.querySelectorAll('.cap-circle').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const v = Number(btn.dataset.cval);
        if (kind === 'headlight') {
          S.lightMode = v;
          toast(`☼ 頭燈已切換為：${LIGHT_NAMES[v]}`);
        } else {
          S.driveMode = v;
          toast(`◈ 駕駛模式已切換為：${DRIVE_NAMES[v]}`);
        }
        closeCapsuleMenu();
        renderCenterTheme();
      };
    });
  }
  document.getElementById('capsuleScrim').onclick = () => closeCapsuleMenu();

  // ==================== SHARED ACTIONS ====================
  function runAction(act) {
    if (act === 'light') {
      S.lightMode = (S.lightMode + 1) % 4;
      toast(`車燈切換：${LIGHT_NAMES[S.lightMode]}`);
    } else if (act === 'rearFog') {
      S.rearFog = !S.rearFog;
      toast(`🌫 後霧燈：${S.rearFog ? '已開啟（儀表同步亮燈）' : '已關閉'}`);
    } else if (act === 'drive') {
      S.driveMode = (S.driveMode + 1) % 3;
      toast(`駕駛模式：${DRIVE_NAMES[S.driveMode]}`);
    } else if (act === 'lock') {
      S.doorLocked = !S.doorLocked;
      if (S.lockSoundOn && !S.ready && S.gear === 'P') {
        window.N7Audio.playLockSound(S.doorLocked, S.lockNightMode);
      }
      toast(S.doorLocked ? '🔒 車門已上鎖（播放內建鎖車音效）' : '🔓 車門已解鎖（播放內建解鎖音效）');
    } else if (act === 'door') {
      S.doorOpen = !S.doorOpen;
      toast(S.doorOpen ? '🚪 模擬駕駛座車門開啟（儀表與中控同步警示）' : '🚪 四門全閉');
    } else if (act === 'surround') {
      if (S.surroundOpen) closeSurround();
      else openSurround(S.gear === 'R' ? 'rear' : 'front', 0);
    } else if (act === 'cycleCluster') {
      const modes = ['fullmap', 'map_around', 'split', 'racing', 'around_full'];
      const labels = ['① 全螢幕地圖', '①-B 地圖＋周圍車輛', '② 置中雙欄', '③ 純油雙指針賽車', '滿版 3D 周圍車輛'];
      const idx = (modes.indexOf(S.clusterMode) + 1) % modes.length;
      setClusterMode(modes[idx]);
      toast(`12.3" 儀表切換：${labels[idx]}`);
    } else if (act === 'prev') {
      S.trackIdx = (S.trackIdx - 1 + TRACKS.length) % TRACKS.length;
      S.trackProg = 0.05;
      toast(`⏮ 上一首：${TRACKS[S.trackIdx].title}（${TRACKS[S.trackIdx].app}）`);
    } else if (act === 'next') {
      S.trackIdx = (S.trackIdx + 1) % TRACKS.length;
      S.trackProg = 0.05;
      toast(`⏭ 下一首：${TRACKS[S.trackIdx].title}（${TRACKS[S.trackIdx].app}）`);
    } else if (act === 'play') {
      S.playing = !S.playing;
      toast(S.playing ? `▶ 繼續播放：${TRACKS[S.trackIdx].title}` : '⏸ 已暫停音樂');
    } else if (act === 'sentry') {
      toggleSentry();
    } else if (act === 'aegis') {
      toggleAegis();
    } else if (act === 'xiaona') {
      S.xiaonaDisabled = !S.xiaonaDisabled;
      updateSystemStrip();
      toast(S.xiaonaDisabled ? '已停用「小納」：省 ~20% CPU 與 600 MB 記憶體' : '已恢復原廠「小納」語音');
    } else if (act === 'freeRam') {
      S.extraRamFreed = 0.45;
      updateSystemStrip();
      toast('🧹 已釋放 450 MB 記憶體（自動保留神盾測速不被誤殺）');
    } else if (act === 'mark') {
      toast('★ 已標記目前周圍車輛並保留前後 3 段環景錄影備查');
    } else if (act === 'engineCabin') {
      S.engineCabin = !S.engineCabin;
      syncExhaustToDMode(S.engineCabin, `車內超跑聲浪（${window.N7Audio.SUPERCAR_PRESETS[S.supercarIdx].name}）`);
    } else if (act === 'engineAvas') {
      S.engineAvas = !S.engineAvas;
      syncExhaustToDMode(S.engineAvas, '車外 AVAS 超跑聲浪（延遲 0.17s）');
    } else if (act === 'engineToggle') {
      const next = !(S.engineCabin || S.engineAvas);
      S.engineCabin = next; S.engineAvas = next;
      syncExhaustToDMode(next, `超跑聲浪（${window.N7Audio.SUPERCAR_PRESETS[S.supercarIdx].name}）`);
    } else if (act === 'fanUp') {
      S.fan = Math.min(9, S.fan + 1); updateBottomBar();
    } else if (act === 'fanDn') {
      S.fan = Math.max(0, S.fan - 1); updateBottomBar();
    } else if (act === 'demo9s') {
      triggerExhaustDemo9s();
      return;
    } else if (act === 'gt6Probe') {
      S.gt6Status = '探測中';
      renderCenterTheme();
      toast('● 正在重新探測 GT6 橋接模組...');
      setTimeout(() => {
        S.gt6Status = '正常';
        renderCenterTheme();
        toast('● GT6 橋接正常（24 FPS 四鏡頭串流在線 · 48°C）');
      }, 650);
      return;
    }
    renderCenterTheme();
    if (document.getElementById('n7PanelOverlay').classList.contains('show')) renderN7Panel();
  }

  // Auto-switch BOTH 12.3" Cluster (Racing Dual-Dial) & 15.6" Center Console (Style D) when Exhaust Sound is toggled!
  // Turning OFF *any* exhaust sound immediately restores BOTH center theme & cluster mode back to previous!
  function syncExhaustToDMode(justTurnedOn, label) {
    if (justTurnedOn) {
      if (S.centerTheme !== 'D') S.prevCenterTheme = S.centerTheme;
      if (S.clusterMode !== 'racing') S.prevClusterMode = S.clusterMode;
      S.centerTheme = 'D';
      setClusterMode('racing');
      toast(`🏎 ${label}開啟：儀表與中控自動切換至 D 賽車跑格模式（物理波導冷啟動點火！）`);
    } else {
      S.centerTheme = S.prevCenterTheme || 'A';
      setClusterMode(S.prevClusterMode || 'map_around');
      toast(`${label}已關閉：儀表與中控自動切回原本介面`);
    }
  }

  function setClusterMode(m) {
    const prev = S.clusterMode;
    if ((prev === 'map_around' && m === 'around_full') || (prev === 'around_full' && m === 'map_around')) {
      S.aroundMorphFrom = prev;
      S.aroundMorphTo = m;
      S.aroundMorphStart = performance.now();
    } else {
      S.aroundMorphStart = 0;
    }
    S.clusterMode = m;
    document.querySelectorAll('#clusterModeTabs .c-tab').forEach(b => {
      b.classList.toggle('on', b.dataset.cmode === m);
    });
  }

  // ==================== PR #34 DUAL-SCREEN CENTER SENTRY (IRON MAN MARK 85 / HAL-9000) ====================
  let renderedCenterSentryStyle = null;
  function syncCenterSentry() {
    const ov = document.getElementById('centerSentryOverlay');
    const stage = document.getElementById('sentryStage');
    const shouldShow = S.gear === 'P' && S.sentryOn && (S.sentryStyle === 'E' || S.sentryStyle === 'A');
    if (!shouldShow) {
      ov.classList.remove('show');
      renderedCenterSentryStyle = null;
      return;
    }
    ov.classList.add('show');
    document.getElementById('btnSentryIron').style.borderColor = S.sentryStyle === 'E' ? '#38bdf8' : '';
    document.getElementById('btnSentryHal').style.borderColor = S.sentryStyle === 'A' ? '#f43f5e' : '';
    if (renderedCenterSentryStyle === S.sentryStyle) {
      updateSentryGazeDom();
      return;
    }
    renderedCenterSentryStyle = S.sentryStyle;
    if (S.sentryStyle === 'E') {
      stage.style.background = 'radial-gradient(circle at 50% 44%, #10253a 0%, #04070d 76%)';
      stage.innerHTML = `
        <div style="position:relative; width:100%; height:100%; display:flex; align-items:flex-end; justify-content:center; overflow:hidden;">
          <img src="assets/sentry_ironman_torso.jpg" alt="Iron Man Torso" style="width:94%; max-height:84%; object-fit:contain; filter:drop-shadow(0 0 28px rgba(56,189,248,0.22)); pointer-events:none; user-select:none;">
          <div class="ironman-reactor"></div>
          <div id="ironHeadWrap" style="position:absolute; top:11%; width:46%; max-width:176px; transform-style:preserve-3d; transition:transform 0.08s ease-out; pointer-events:none;">
            <img src="assets/sentry_ironman_head.png" alt="Iron Man Head" style="width:100%; display:block; filter:drop-shadow(0 12px 24px rgba(0,0,0,0.85)); user-select:none;">
          </div>
          <div style="position:absolute; top:10px; left:12px; font-size:9px; font-weight:800; color:#7dd3fc; letter-spacing:0.12em;">MARK 85 · 雙螢幕哨兵</div>
          <div style="position:absolute; top:10px; right:12px; font-size:9px; font-weight:800; color:#f87171;">● REC 360°</div>
        </div>`;
    } else {
      stage.style.background = 'radial-gradient(circle at 50% 48%, #28060c 0%, #020306 72%)';
      stage.innerHTML = `
        <div style="position:relative; width:230px; height:230px; border-radius:50%; border:7px solid #ff2438; background:radial-gradient(circle,#1c0509,#06080c); box-shadow:0 0 65px rgba(255,36,56,0.48), inset 0 0 38px rgba(255,36,56,0.35); display:flex; align-items:center; justify-content:center;">
          <div id="halPupil" style="width:112px; height:112px; border-radius:50%; background:radial-gradient(circle at 46% 44%, #fff6f6 0%, #ff2a3c 32%, #52040d 72%, #180205 100%); box-shadow:0 0 36px #ff2438; transition:transform 0.08s ease-out;"></div>
        </div>
        <div style="position:absolute; bottom:24px; font-size:15px; font-weight:900; letter-spacing:0.22em; color:#fecdd3;">HAL-9000 SENTRY</div>`;
    }
    updateSentryGazeDom();
  }

  function updateSentryGazeDom() {
    if (!document.getElementById('centerSentryOverlay').classList.contains('show')) return;
    const head = document.getElementById('ironHeadWrap');
    if (head) {
      head.style.transform = `translateX(${(S.gazeX * 16).toFixed(1)}px) translateY(${(S.gazeY * 6).toFixed(1)}px) rotateY(${(S.gazeX * 26).toFixed(1)}deg) rotateX(${(-S.gazeY * 12).toFixed(1)}deg)`;
    }
    const pupil = document.getElementById('halPupil');
    if (pupil) {
      pupil.style.transform = `translate(${(S.gazeX * 26).toFixed(1)}px, ${(S.gazeY * 22).toFixed(1)}px)`;
    }
    const txt = document.getElementById('sentryGazeTxt');
    if (txt) {
      txt.textContent = S.gazeHover
        ? `● 鎖定目標（方位 ${Math.round(S.gazeX * 45)}°）`
        : '● 360° 掃描中（移動游標／手指測試轉頭）';
    }
  }

  function toggleSentry() {
    S.sentryOn = !S.sentryOn;
    const btn = document.getElementById('btnSentryTop');
    btn.textContent = `👁 哨兵：${S.sentryOn ? '開' : '關'}`;
    btn.classList.toggle('danger', S.sentryOn);
    btn.classList.toggle('active', S.sentryOn);
    const sLabel = S.sentryStyle === 'E' ? '鋼鐵人 Mark 85 雙螢幕互動哨兵' :
                   S.sentryStyle === 'A' ? 'HAL-9000 雙螢幕紅眼哨兵' : `哨兵樣式 ${S.sentryStyle}`;
    toast(S.sentryOn ? (S.gear === 'P' ? `四鏡頭哨兵已啟動：${sLabel}` : '四鏡頭哨兵已預約：切入 P 檔自動點亮雙螢幕哨兵') : '四鏡頭哨兵已關閉');
    syncCenterSentry();
    renderCenterTheme();
  }

  function toggleAegis() {
    S.aegisAlert = !S.aegisAlert;
    S.aegisDist = 240;
    const btn = document.getElementById('btnAegisDemo');
    btn.classList.toggle('active', S.aegisAlert);
    btn.textContent = `🚨 神盾警示：${S.aegisAlert ? '開' : '關'}`;
    if (S.aegisAlert) {
      if (S.aegisRunning) {
        window.N7Audio.playAegisBeep();
        toast('🚨 神盾測速警示開啟（前方 240m 固定測速 70，超速紅閃！）');
      } else {
        toast('🚨 神盾警示已開啟（目前 P 檔模擬未啟動，切入 D 檔即自動顯示！）');
      }
    } else {
      toast('🚨 神盾測速警示已關閉（D 檔將顯示「神盾 運行中」）');
    }
    renderCenterTheme();
  }

  // ==================== FLOATING MULTI-WINDOW APPS (MAX 3 WINDOWS) ====================
  function openFloatingApp(appId) {
    document.getElementById('appDrawerOverlay').classList.remove('show');
    const app = APPS.find(a => a.id === appId);
    if (!app) return;
    if (!S.openWindows.includes(appId)) {
      if (S.openWindows.length >= 3) S.openWindows.shift();
      S.openWindows.push(appId);
    }
    S.activeWindowIdx = S.openWindows.indexOf(appId);
    renderFloatingApp();
    toast(`以浮動視窗開啟 ${app.label}（目前共 ${S.openWindows.length} / 3 個視窗）`);
  }

  function renderFloatingApp() {
    const box = document.getElementById('floatApp');
    if (S.activeWindowIdx < 0 || !S.openWindows[S.activeWindowIdx]) {
      box.classList.remove('show');
      return;
    }
    const app = APPS.find(a => a.id === S.openWindows[S.activeWindowIdx]);
    box.classList.add('show');
    document.getElementById('floatAppTitle').textContent = `${app.icon} ${app.label}（視窗 ${S.activeWindowIdx + 1}/${S.openWindows.length}）`;
    document.getElementById('floatAppBody').innerHTML = `
      <div>
        <div style="font-size:15px; font-weight:900; color:${app.color}; margin-bottom:6px;">${app.icon} ${app.label} 運行中</div>
        <p style="font-size:11px; color:#cbd5e1; line-height:1.55;">${app.desc}</p>
      </div>
      <div style="background:#112038; border-radius:10px; padding:10px; font-size:10px; color:#7dd3fc;">
        ● 支援同時開啟最多 3 個浮動視窗，點右上角「切換視窗」可一鍵在 ${S.openWindows.map(id => APPS.find(x => x.id === id).label.split(' ')[0]).join(' / ')} 間切換！
      </div>`;
  }

  // ==================== n7 PRO 6-CATEGORY CONTROL PANEL ====================
  function renderN7Panel() {
    document.querySelectorAll('#panelCatTabs .cat-pill').forEach(b => {
      b.classList.toggle('on', b.dataset.cat === S.activePanelCat);
    });
    const list = document.getElementById('panelList');
    const row = (title, sub, btnTxt, on, id, cls = '') => `
      <div class="p-row">
        <div><div class="pr-t">${title}</div><div class="pr-s">${sub}</div></div>
        <button class="p-toggle ${cls} ${on ? 'on' : ''}" data-pid="${id}">${btnTxt}</button>
      </div>`;

    if (S.activePanelCat === 'cam') {
      list.innerHTML =
        row('1:1 環景浮動座艙', '6×9m 純平直鳥瞰＋前後動態導引線，R→D 自動續顯 5 秒', S.surroundOpen ? '開啟中' : '開啟', S.surroundOpen, 'p_surr') +
        row('儀表「長條後畫面」', '170° 電子後視鏡＋四段大燈防眩（P/N/D 可用）', S.stripRearOn ? '開啟' : '關閉', S.stripRearOn, 'p_rear') +
        row('儀表「窄巷前畫面」', '雙側前輪＋橘色車寬線（D 檔 <20 km/h 自動彈出）', S.stripAheadOn ? '開啟' : '關閉', S.stripAheadOn, 'p_ahead') +
        row('AI 3D 周圍車輛（滿版儀表）', 'Hexagon DSP 14.3ms 加速 · 彎道同步 3D 車流', S.clusterMode === 'around_full' ? '滿版開' : '切換', S.clusterMode === 'around_full', 'p_aroundFull');
    } else if (S.activePanelCat === 'screen') {
      list.innerHTML =
        row('12.3" 儀表駕駛樣式', '在 全螢幕地圖 / 地圖+周圍 / 置中雙欄 / 賽車雙指針 間切換', '切換樣式', true, 'p_cstyle') +
        row('儀表實車車體樣式', `目前：${S.carStyle === 2 ? '樣式 2（5 座俯視）' : '樣式 3（高角度立體車尾）'}`, `樣式 ${S.carStyle}`, true, 'p_carstyle') +
        row('雙螢幕開機迎賓特效', `目前：${WELCOME_ANIMS[S.welcomeAnimIdx].name} ＋ ${WELCOME_ANIMS[S.welcomeAnimIdx].sound}`, '▶ 預覽', true, 'p_welcome', 'mint') +
        row('READY 起動雙螢幕光效＆音效', `目前音效：${S.readySound}（P 檔換檔／踩煞車自動觸發）`, '▶ 試看', S.readyShowOn, 'p_readyPreview', 'mint') +
        row('切換 READY 起動音效', 'R1 光能展開 / R2 清亮雙音 / R3 低沉脈衝 / 靜音', S.readySound, S.readySound !== 'OFF', 'p_readySound');
    } else if (S.activePanelCat === 'audio') {
      const sp = window.N7Audio.SUPERCAR_PRESETS[S.supercarIdx];
      const am = window.N7Audio.getAcousticMode();
      const amNames = { street: '街道 Street', track: '賽道 Track', cabin: '車艙 Cabin' };
      list.innerHTML =
        row('車內超跑模擬聲浪（48kHz）', `${sp.name}（${sp.desc}）· 按住加速或拉車速自動換檔`, S.engineCabin ? '開啟' : '關閉', S.engineCabin, 'p_ecab') +
        row('車外 AVAS 超跑聲浪', `延遲 ${S.lockSoundAppOff ? '0.17 秒' : '1.05 秒'} · 220Hz 高通泛音激勵`, S.engineAvas ? '開啟' : '關閉', S.engineAvas, 'p_eavas') +
        row('切換 6 款超跑車型', `目前第 ${S.supercarIdx + 1}/6 款：${sp.name}`, '換車型', true, 'p_spnext', 'mint') +
        row('聲學模式（Street / Track / Cabin）', `目前：${amNames[am]}（影響換檔時機、排氣閥門與 EQ）`, am.toUpperCase(), true, 'p_amode') +
        row('▶ 9 秒實機換檔示範', '怠速 → P檔拉轉 → D檔 0–185km/h 連續升檔 → 收油降檔放炮', '▶ 試聽', true, 'p_demo9s', 'mint') +
        row('車外大聲公＆台灣真人語音', '全檔位皆可播放、換檔不中斷（點右側立即播報）', '📢 試播', true, 'p_avasSpeak') +
        row('內建鎖車音效（免裝 LockSound）', `夜間降低音量：${S.lockNightMode ? '開' : '關'} · 支援上鎖／解鎖試聽`, '▶ 試聽', S.lockSoundOn, 'p_lockTest');
    } else if (S.activePanelCat === 'sentry') {
      const sNames = { E: 'E 鋼鐵人', A: 'A HAL紅眼', B: 'B 雷達', C: 'C 極簡黑', D: 'D 雙環' };
      list.innerHTML =
        row('GT6 四鏡頭哨兵偵測', 'P 檔四魚眼 15–120cm 靠近＆三鏡碰撞偵測（免停 360）', S.sentryOn ? '偵測中' : '待機', S.sentryOn, 'p_sentry') +
        row('雙螢幕哨兵樣式（E / A–D）', 'E 鋼鐵人 Mark 85 與 A HAL 紅眼支援中控即時轉頭／眼球追蹤', sNames[S.sentryStyle], true, 'p_sstyle', 'mint') +
        row('神盾測速照相警報模擬', '入 D 檔自動背景啟動並隱藏小圈圈，超速紅卡強提醒', S.aegisAlert ? '警報中' : '模擬', S.aegisAlert, 'p_aegis');
    } else if (S.activePanelCat === 'keys') {
      list.innerHTML =
        row('原廠語音「小納」減負開關', '停用立即省 ~20% CPU 與 600 MB 記憶體（OTA 前可恢復）', S.xiaonaDisabled ? '已停用' : '使用中', S.xiaonaDisabled, 'p_xiaona', 'mint') +
        row('方向盤 TRIP / ★ 自訂鍵', 'TRIP：單擊1.25s縮放地圖⇄3D周圍 / 雙擊環景 / 長按後鏡', '已啟用', true, 'p_keyhint') +
        row('方向盤左右鍵串流切歌', 'Apple Music / Spotify / YT Music 短按切歌，長按原廠', '已啟用', true, 'p_skipTest');
    } else {
      const adasLabels = ['正常', '高溫暫停', '碰撞預警', 'AEB急煞'];
      list.innerHTML =
        row('儀表 ADAS 警示分類模擬', '依狀態區分黃色暫停／高溫，紅色碰撞預警與 AEB 閃爍', adasLabels[S.adasWarn], S.adasWarn > 0, 'p_adas') +
        row('停用「儀表投影設定」', '省 ~10% CPU，由 n7 Pro 接手巡檢並自動防反彈', S.projDisabled ? '已停用' : '使用中', S.projDisabled, 'p_proj', 'mint') +
        row('停用外部 LockSound', '省 單核 15%（整體 2%）CPU / 18MB RAM，聲浪降為 0.17s', S.lockSoundAppOff ? '已停用' : '使用中', S.lockSoundAppOff, 'p_lockoff', 'mint') +
        row('一鍵釋放記憶體', '清理背景導航與快取，同時保護神盾測速不中斷', '釋放', true, 'p_freeram') +
        row('HA / Apple HomeKit 即時門鎖', 'ECDH 公鑰配對＋單次簽章（限 P 檔安全開關鎖）', '已配對', true, 'p_haLock', 'mint');
    }

    list.querySelectorAll('[data-pid]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.pid;
        if (id === 'p_surr') { document.getElementById('n7PanelOverlay').classList.remove('show'); runAction('surround'); }
        else if (id === 'p_rear') { S.stripRearOn = !S.stripRearOn; toast(`儀表長條後畫面：${S.stripRearOn ? '開啟' : '關閉'}`); }
        else if (id === 'p_ahead') { S.stripAheadOn = !S.stripAheadOn; toast(`儀表窄巷前畫面：${S.stripAheadOn ? '開啟（D 檔 <20 km/h 自動顯示）' : '關閉'}`); }
        else if (id === 'p_aroundFull') { setClusterMode(S.clusterMode === 'around_full' ? 'fullmap' : 'around_full'); }
        else if (id === 'p_cstyle') { runAction('cycleCluster'); }
        else if (id === 'p_carstyle') { S.carStyle = S.carStyle === 2 ? 3 : 2; toast(`儀表車體切換為：樣式 ${S.carStyle}`); }
        else if (id === 'p_sstyle') {
          const arr = ['E', 'A', 'B', 'C', 'D'];
          const names = { E: 'E 鋼鐵人 Mark 85（雙螢幕）', A: 'A HAL-9000 紅眼（雙螢幕）', B: 'B 360 雷達', C: 'C OLED 極簡黑', D: 'D 雙環儀表' };
          S.sentryStyle = arr[(arr.indexOf(S.sentryStyle) + 1) % arr.length];
          syncCenterSentry();
          toast(`哨兵樣式切換為：${names[S.sentryStyle]}`);
        }
        else if (id === 'p_adas') {
          S.adasWarn = (S.adasWarn + 1) % 4;
          const msgs = ['ADAS 恢復正常顯示', '模擬：⚠ ADAS 暫停／異常（日曬高溫，黃字）', '模擬：⚠ 前方碰撞預警（紅字）', '模擬：⚠ AEB 緊急煞車作動中（紅閃）'];
          toast(msgs[S.adasWarn]);
        }
        else if (id === 'p_welcome') {
          S.welcomeAnimIdx = (S.welcomeAnimIdx + 1) % WELCOME_ANIMS.length;
          document.getElementById('n7PanelOverlay').classList.remove('show');
          playWelcomeAnimation();
        }
        else if (id === 'p_readyPreview') {
          document.getElementById('n7PanelOverlay').classList.remove('show');
          triggerReadyEffect('手動預覽');
        }
        else if (id === 'p_readySound') {
          const arr = ['R1', 'R2', 'R3', 'OFF'];
          const names = { R1: 'R1 光能展開', R2: 'R2 清亮雙音', R3: 'R3 低沉脈衝', OFF: '靜音' };
          S.readySound = arr[(arr.indexOf(S.readySound) + 1) % arr.length];
          if (S.readySound !== 'OFF') window.N7Audio.playReadySound(S.readySound);
          toast(`READY 音效切換為：${names[S.readySound]}`);
        }
        else if (id === 'p_ecab') { runAction('engineCabin'); }
        else if (id === 'p_eavas') { runAction('engineAvas'); }
        else if (id === 'p_spnext') {
          S.supercarIdx = (S.supercarIdx + 1) % 6;
          const sp = window.N7Audio.setPreset(S.supercarIdx, S.engineCabin, S.engineAvas);
          toast(`超跑聲浪切換為：${sp.name}（${sp.desc}）`);
        }
        else if (id === 'p_amode') {
          const arr = ['street', 'track', 'cabin'];
          const names = { street: '街道 Street', track: '賽道 Track', cabin: '車艙 Cabin' };
          const next = arr[(arr.indexOf(window.N7Audio.getAcousticMode()) + 1) % arr.length];
          window.N7Audio.setAcousticMode(next);
          toast(`聲學模式切換為：${names[next]}`);
        }
        else if (id === 'p_demo9s') {
          document.getElementById('n7PanelOverlay').classList.remove('show');
          triggerExhaustDemo9s();
        }
        else if (id === 'p_avasSpeak') { triggerAvasBroadcast(); }
        else if (id === 'p_lockTest') { window.N7Audio.playLockSound(true, false); toast('▶ 已透過車外 AVAS 試聽上鎖音效'); }
        else if (id === 'p_sentry') { toggleSentry(); }
        else if (id === 'p_aegis') { toggleAegis(); }
        else if (id === 'p_xiaona') { runAction('xiaona'); }
        else if (id === 'p_keyhint') { toast('請直接點擊左側方向盤上的 TRIP 與 ★ 星星鍵體驗！'); }
        else if (id === 'p_skipTest') { runAction('next'); }
        else if (id === 'p_proj') { S.projDisabled = !S.projDisabled; updateSystemStrip(); toast(S.projDisabled ? '已停用儀表投影設定（省 ~10% CPU）' : '已恢復儀表投影設定'); }
        else if (id === 'p_lockoff') { S.lockSoundAppOff = !S.lockSoundAppOff; updateSystemStrip(); toast(S.lockSoundAppOff ? '已停用外部 LockSound（省 單核 15% CPU / 18MB，延遲降至 0.17s）' : '已恢復外部 LockSound'); }
        else if (id === 'p_freeram') { runAction('freeRam'); }
        else if (id === 'p_haLock') {
          if (S.gear !== 'P') toast('⚠ 安全保護：HA / HomeKit 即時門鎖僅限 P 檔操作');
          else runAction('lock');
        }
        renderN7Panel();
        renderCenterTheme();
      };
    });
  }

  function playWelcomeAnimation() {
    const w = WELCOME_ANIMS[S.welcomeAnimIdx];
    document.getElementById('welcomeTitle').textContent = 'LUXGEN n7 PRO';
    document.getElementById('welcomeSub').textContent = `${w.name} · ${w.sound} 劇院立體聲`;
    const c1 = document.getElementById('clusterWelcome');
    const c2 = document.getElementById('centerWelcome');
    c1.classList.remove('show'); c2.classList.remove('show');
    void c1.offsetWidth;
    c1.classList.add('show'); c2.classList.add('show');
    window.N7Audio.playWelcome(w.sound);
    toast(`✨ 雙螢幕同步迎賓：${w.name}（${w.sound}）`);
    setTimeout(() => { c1.classList.remove('show'); c2.classList.remove('show'); }, 2650);
  }

  function triggerReadyEffect(reason = 'P 檔踩煞車') {
    S.ready = true;
    if (!S.readyShowOn) return;
    S.readyAnimStart = performance.now();
    window.N7Audio.playReadySound(S.readySound);
    const names = { R1: 'R1 光能展開', R2: 'R2 清亮雙音', R3: 'R3 低沉脈衝', OFF: '靜音' };
    toast(`⚡ ${reason}：雙螢幕同步觸發 READY 光能展開（${names[S.readySound]}）`);
  }
  document.getElementById('centerReadyCanvas').onclick = () => {
    S.readyAnimStart = 0;
    document.getElementById('centerReadyCanvas').classList.remove('show');
  };

  function triggerAvasBroadcast() {
    const phrases = [
      '您好，車輛準備起步，請注意安全。',
      '不好意思借過一下，謝謝您！',
      'n7 Pro 車外廣播系統測試中，全檔位皆可使用。',
    ];
    const msg = phrases[Math.floor(Math.random() * phrases.length)];
    window.N7Audio.speakAvas(msg);
    toast(`📢 車外 AVAS 真人語音廣播（${S.gear} 檔不中斷）：「${msg}」`);
  }

  // ==================== MULTI-CLICK & LONG-PRESS STEERING WHEEL HANDLER ====================
  function bindSmartButton(el, { onSingle, onDouble, onLong }) {
    let downAt = 0, longTimer = null, clickTimer = null, longFired = false, clicks = 0;
    const start = (e) => {
      e.preventDefault();
      downAt = Date.now();
      longFired = false;
      longTimer = setTimeout(() => {
        longFired = true;
        clicks = 0;
        clearTimeout(clickTimer);
        if (onLong) onLong();
      }, 480);
    };
    const end = () => {
      clearTimeout(longTimer);
      if (longFired || !downAt) return;
      downAt = 0;
      clicks += 1;
      if (onDouble) {
        if (clicks === 2) {
          clearTimeout(clickTimer);
          clicks = 0;
          onDouble();
        } else {
          clickTimer = setTimeout(() => {
            clicks = 0;
            if (onSingle) onSingle();
          }, 240);
        }
      } else {
        clicks = 0;
        if (onSingle) onSingle();
      }
    };
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointerleave', () => clearTimeout(longTimer));
  }

  // ==================== WIRE UP ALL CONTROLS ====================
  // Top demo bar
  document.getElementById('btnWelcome').onclick = () => {
    S.welcomeAnimIdx = (S.welcomeAnimIdx + 1) % WELCOME_ANIMS.length;
    playWelcomeAnimation();
  };
  document.getElementById('btnSurroundTop').onclick = () => runAction('surround');
  document.getElementById('btnAegisDemo').onclick = () => toggleAegis();
  document.getElementById('btnChargeDemo').onclick = () => {
    S.charging = !S.charging;
    document.getElementById('btnChargeDemo').classList.toggle('active', S.charging);
    toast(S.charging ? '⚡ 模擬接上充電槍：雙螢幕自動顯示充電功率與預估充完時間' : '⚡ 已拔除充電槍');
    renderCenterTheme();
  };
  document.getElementById('btnDoorDemo').onclick = () => runAction('door');
  function triggerExhaustDemo9s() {
    if (!S.engineCabin && !S.engineAvas) {
      S.engineCabin = true;
      syncExhaustToDMode(true, `車內超跑聲浪（${window.N7Audio.SUPERCAR_PRESETS[S.supercarIdx].name}）`);
      renderCenterTheme();
    }
    window.N7Audio.triggerDemo();
    toast('🏎 啟動實機 9 秒換檔示範：P 檔拉轉 → D 檔連續升檔 D1–D5 → 收油放炮！');
  }

  document.getElementById('btnSentryTop').onclick = () => toggleSentry();
  document.getElementById('btnAvasQuick').onclick = () => triggerAvasBroadcast();
  document.getElementById('btnExhaustDemo').onclick = () => triggerExhaustDemo9s();

  // Cluster mode tabs
  document.querySelectorAll('#clusterModeTabs .c-tab').forEach(b => {
    b.onclick = () => setClusterMode(b.dataset.cmode);
  });

  // Steering wheel angle slider
  const steerSlider = document.getElementById('steerSlider');
  function setSteer(deg) {
    S.steerDeg = deg;
    steerSlider.value = deg;
    document.getElementById('angleBadge').textContent = `${deg > 0 ? '+' : ''}${deg}°`;
    document.getElementById('wheelRotator').style.transform = `rotate(${deg * 0.45}deg)`;
  }
  steerSlider.oninput = () => setSteer(Number(steerSlider.value));
  document.getElementById('btnSteerReset').onclick = () => setSteer(0);

  // Steering Wheel Physical Buttons
  // Left: ACC / TRIP | Right: 音量+/- · 上一首/下一首 · ★ 星星鍵
  document.getElementById('swAcc').onclick = () => {
    S.accMode = (S.accMode + 1) % 4;
    document.getElementById('swAcc').classList.toggle('on', S.accMode > 0);
    toast(`定速模式切換：${ACC_NAMES[S.accMode]}`);
  };
  bindSmartButton(document.getElementById('swTrip'), {
    onSingle: () => {
      const next = S.clusterMode === 'around_full' ? 'map_around' : 'around_full';
      setClusterMode(next);
      toast(next === 'around_full' ? 'TRIP 單擊：1.25s 縮放切換至「滿版 3D 周圍車輛」' : 'TRIP 單擊：1.25s 縮放返回「Google Maps＋3D 周圍」');
    },
    onDouble: () => runAction('surround'),
    onLong: () => { S.stripRearOn = !S.stripRearOn; toast(`TRIP 長按：儀表長條後畫面 ${S.stripRearOn ? '開啟' : '關閉'}`); },
  });
  document.getElementById('swVolUp').onclick = () => { S.volume = Math.min(36, S.volume + 2); updateBottomBar(); toast(`🔊 純媒體音量：${S.volume} / 36`); };
  document.getElementById('swVolDn').onclick = () => { S.volume = Math.max(0, S.volume - 2); updateBottomBar(); toast(`🔉 純媒體音量：${S.volume} / 36`); };
  bindSmartButton(document.getElementById('swPrev'), {
    onSingle: () => runAction('prev'),
    onLong: () => toast('◄ 長按：完整保留原廠方向盤切歌鍵功能'),
  });
  bindSmartButton(document.getElementById('swNext'), {
    onSingle: () => runAction('next'),
    onLong: () => toast('► 長按：完整保留原廠方向盤切歌鍵功能'),
  });
  bindSmartButton(document.getElementById('swStar'), {
    onSingle: () => {
      S.centerTheme = S.centerTheme === 'OEM' ? 'A' : 'OEM';
      renderCenterTheme();
      toast(S.centerTheme === 'OEM' ? '★ 單擊：一鍵切回原廠桌面' : '★ 單擊：一鍵喚回 n7 Pro 客製中控');
    },
    onDouble: () => toggleSentry(),
    onLong: () => runAction('engineToggle'),
  });

  // Gear Row & Turn Signal Row
  document.querySelectorAll('#gearRow .gear-btn').forEach(b => {
    b.onclick = () => setGear(b.dataset.gear);
  });
  document.querySelectorAll('#turnRow .turn-btn').forEach(b => {
    b.onclick = () => {
      S.turn = b.dataset.turn;
      document.querySelectorAll('#turnRow .turn-btn').forEach(x => x.classList.toggle('on', x.dataset.turn === S.turn));
      if (S.turn !== '0') toast(`${S.turn === 'L' ? '◄ 左' : '► 右'}方向燈開啟：儀表即時顯影 USB 盲點側鏡頭（BVM）`);
    };
  });

  // Pedals & Speed Slider
  const speedSlider = document.getElementById('speedSlider');
  let accelHeld = false, brakeHeld = false, sliderPinned = false;
  const btnAccel = document.getElementById('btnAccel');
  const btnBrake = document.getElementById('btnBrake');
  btnAccel.addEventListener('pointerdown', () => {
    sliderPinned = false;
    S.ready = true; accelHeld = true; btnAccel.classList.add('held');
    if ((S.gear === 'P' || S.gear === 'N') && !(S.engineCabin || S.engineAvas)) {
      setGear('D');
    }
  });
  const releaseAccel = () => { accelHeld = false; btnAccel.classList.remove('held'); };
  btnAccel.addEventListener('pointerup', releaseAccel);
  btnAccel.addEventListener('pointerleave', releaseAccel);

  btnBrake.addEventListener('pointerdown', () => {
    sliderPinned = false;
    brakeHeld = true; S.braking = true; btnBrake.classList.add('held');
    if (S.gear === 'P') triggerReadyEffect();
  });
  const releaseBrake = () => { brakeHeld = false; S.braking = false; btnBrake.classList.remove('held'); };
  btnBrake.addEventListener('pointerup', releaseBrake);
  btnBrake.addEventListener('pointerleave', releaseBrake);

  speedSlider.oninput = () => {
    sliderPinned = true;
    S.speed = Number(speedSlider.value);
    if (S.speed > 0 && S.gear === 'P') setGear('D');
    if (S.speed > 0) S.ready = true;
    document.getElementById('speedLabel').textContent = `${Math.round(S.speed)} km/h`;
  };

  // Center Console Top Bar, Overlays & Bottom Bar
  document.querySelectorAll('#themeSwitcher .sw-mode').forEach(b => {
    b.onclick = () => { S.centerTheme = b.dataset.theme; renderCenterTheme(); };
  });
  document.getElementById('btnAppDrawer').onclick = () => {
    document.getElementById('n7PanelOverlay').classList.remove('show');
    document.getElementById('appDrawerOverlay').classList.toggle('show');
  };
  document.getElementById('btnCloseDrawer').onclick = () => document.getElementById('appDrawerOverlay').classList.remove('show');
  document.getElementById('btnN7Panel').onclick = () => {
    document.getElementById('appDrawerOverlay').classList.remove('show');
    document.getElementById('n7PanelOverlay').classList.toggle('show');
    renderN7Panel();
  };
  document.getElementById('btnClosePanel').onclick = () => document.getElementById('n7PanelOverlay').classList.remove('show');
  document.querySelectorAll('#panelCatTabs .cat-pill').forEach(b => {
    b.onclick = () => { S.activePanelCat = b.dataset.cat; renderN7Panel(); };
  });
  document.getElementById('tbTbox').onclick = () => toast('● T-Box 狀態正常（原廠熱點與區網橋接連線中）');
  document.getElementById('tbWifi').onclick = () => toast('● 車機 Wi-Fi 連線中（可於此切換 T-Box Wi-Fi 網路）');
  document.getElementById('tbHotspot').onclick = () => toast('● 車機熱點已開啟（供 GT6 與行動裝置自動連線）');

  // Surround overlay buttons
  document.getElementById('btnCloseSurround').onclick = () => closeSurround();
  document.querySelectorAll('.surr-cam-btn[data-scam]').forEach(b => {
    b.onclick = () => { S.surroundCam = b.dataset.scam; syncSurroundButtons(); };
  });
  document.getElementById('btnSurrGuides').onclick = () => { S.surroundGuides = !S.surroundGuides; syncSurroundButtons(); };
  document.getElementById('btnSurrPark').onclick = () => {
    S.parkGuideOn = !S.parkGuideOn;
    if (S.parkGuideOn && !S.parkTarget) S.parkTarget = { x: 52, y: 194 };
    syncSurroundButtons();
    toast(S.parkGuideOn ? '🅿 階段 1A 互動停車導引已開啟（可點擊鳥瞰圖任意車位重設目標）' : '🅿 互動停車導引已關閉');
  };
  document.getElementById('surrBirdCanvas').addEventListener('click', (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * e.currentTarget.width;
    const y = ((e.clientY - rect.top) / rect.height) * e.currentTarget.height;
    S.parkGuideOn = true;
    S.parkTarget = { x, y };
    syncSurroundButtons();
    toast('🅿 已鎖定鳥瞰目標車位：規劃倒車軌跡與方向盤建議');
  });

  // PR #34 Dual-Screen Center Sentry gaze tracking & controls
  const sentryStageEl = document.getElementById('sentryStage');
  const updateGazeFromEvent = (e) => {
    const r = sentryStageEl.getBoundingClientRect();
    S.gazeHover = true;
    S.gazeX = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    S.gazeY = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    updateSentryGazeDom();
  };
  sentryStageEl.addEventListener('pointermove', updateGazeFromEvent);
  sentryStageEl.addEventListener('pointerdown', updateGazeFromEvent);
  sentryStageEl.addEventListener('pointerleave', () => { S.gazeHover = false; });
  document.getElementById('btnSentryIron').onclick = () => {
    S.sentryStyle = 'E';
    syncCenterSentry();
    toast('已切換為：鋼鐵人 Mark 85 雙螢幕互動哨兵');
  };
  document.getElementById('btnSentryHal').onclick = () => {
    S.sentryStyle = 'A';
    syncCenterSentry();
    toast('已切換為：HAL-9000 雙螢幕紅眼哨兵');
  };
  document.getElementById('btnSentryExit').onclick = () => toggleSentry();
  document.getElementById('btnSurrExtend').onclick = () => {
    if (S.gear === 'D') {
      openSurround('front', (S.surroundCountdown || 0) + 5);
      toast(`D 檔前鏡續顯延長至 ${S.surroundCountdown} 秒`);
    } else {
      toast('切入 D 檔時將自動啟用 5 秒前鏡續顯保留');
    }
  };

  // Floating app bar controls
  document.getElementById('floatAppClose').onclick = () => {
    S.openWindows.splice(S.activeWindowIdx, 1);
    S.activeWindowIdx = S.openWindows.length - 1;
    renderFloatingApp();
  };
  document.getElementById('floatAppCycle').onclick = () => {
    if (S.openWindows.length > 1) {
      S.activeWindowIdx = (S.activeWindowIdx + 1) % S.openWindows.length;
      renderFloatingApp();
    }
  };

  // Populate App Drawer Grid
  document.getElementById('drawerGrid').innerHTML = APPS.map(a => `
    <button data-dapp="${a.id}" style="background:#142136; border:1px solid rgba(148,163,184,0.28); border-radius:12px; padding:14px 6px; color:#f8fafc; cursor:pointer; display:flex; flex-direction:column; align-items:center; gap:6px;">
      <span style="font-size:24px; color:${a.color}; font-weight:900;">${a.icon}</span>
      <span style="font-size:10.5px; font-weight:800;">${a.label}</span>
    </button>`).join('');
  document.querySelectorAll('[data-dapp]').forEach(b => {
    b.onclick = () => openFloatingApp(b.dataset.dapp);
  });

  // Self-Built 9-Slot Bottom Bar (PR #34: 🚗 opens 1:1 Surround!)
  document.querySelectorAll('#bottomBar .bb-slot').forEach(b => {
    b.onclick = () => {
      const k = b.dataset.bb;
      if (k === 'car') { runAction('surround'); }
      else if (k === 'music') openFloatingApp('music');
      else if (k === 'ac') { S.ac = !S.ac; updateBottomBar(); renderCenterTheme(); }
      else if (k === 'tl') { S.tempL = S.tempL >= 28 ? 18 : S.tempL + 0.5; updateBottomBar(); renderCenterTheme(); }
      else if (k === 'tr') { S.tempR = S.tempR >= 28 ? 18 : S.tempR + 0.5; updateBottomBar(); renderCenterTheme(); }
      else if (k === 'fan') { S.fan = (S.fan + 1) % 10; updateBottomBar(); renderCenterTheme(); }
      else if (k === 'df') { S.defFront = !S.defFront; updateBottomBar(); toast(`前擋除霧：${S.defFront ? '開啟' : '關閉'}`); }
      else if (k === 'dr') { S.defRear = !S.defRear; updateBottomBar(); toast(`後擋除霧：${S.defRear ? '開啟' : '關閉'}`); }
      else if (k === 'vol') { S.volume = (S.volume + 4) % 36; updateBottomBar(); toast(`🔊 純媒體音量：${S.volume} / 36`); }
    };
  });

  // ==================== 60 FPS SIMULATION LOOP ====================
  let lastBlink = 0;
  let lastTs = performance.now();

  function tick(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    S.t += dt;

    // Physics: Accelerator (P/N free-rev or D/R accelerate to 220 km/h) / Brake / Natural Coasting
    if (accelHeld) {
      S.throttle = Math.min(1, S.throttle + dt * 3.8);
      if (S.gear !== 'P' && S.gear !== 'N') {
        const maxS = S.gear === 'R' ? 24 : 220;
        const gain = S.driveMode === 2 ? 46 : S.driveMode === 1 ? 34 : 24;
        S.speed = Math.min(maxS, S.speed + gain * dt);
        speedSlider.value = Math.round(S.speed);
        document.getElementById('speedLabel').textContent = `${Math.round(S.speed)} km/h`;
      }
    } else {
      S.throttle = Math.max(0, S.throttle - dt * 5.2);
      if (brakeHeld && S.speed > 0) {
        S.speed = Math.max(0, S.speed - 75 * dt);
        speedSlider.value = Math.round(S.speed);
        document.getElementById('speedLabel').textContent = `${Math.round(S.speed)} km/h`;
      } else if (!sliderPinned && S.speed > 0 && S.gear !== 'P') {
        // Gentle natural coasting deceleration so releasing accel triggers overrun crackle pops & downshifts!
        S.speed = Math.max(0, S.speed - 16 * dt);
        speedSlider.value = Math.round(S.speed);
        document.getElementById('speedLabel').textContent = `${Math.round(S.speed)} km/h`;
      }
    }

    if (S.speed > 0.5) {
      S.roadOffset += (S.speed / 3.6) * dt * 2.2;
      S.tripA += (S.speed / 3600) * dt;
      if (S.aegisAlert) {
        S.aegisDist -= (S.speed / 3.6) * dt;
        if (S.aegisDist < 10) S.aegisDist = 280;
      }
    }

    // Turn signal blinker @ 1.3 Hz
    if (ts - lastBlink > 380) {
      lastBlink = ts;
      S.blinkOn = !S.blinkOn;
      if (S.turn !== '0') window.N7Audio.playTurnClick(S.blinkOn);
    }

    if (S.playing) {
      S.trackProg = (S.trackProg + dt * 0.0045) % 1;
    }

    // Autonomous sentry gaze scan when idle (stops immediately when user moves cursor/finger)
    if (S.gear === 'P' && S.sentryOn && !S.gazeHover) {
      S.gazeX = Math.sin(S.t * 0.85) * 0.72;
      S.gazeY = Math.sin(S.t * 0.55) * 0.28;
      updateSentryGazeDom();
    }

    renderClusterFrame();
    drawSurroundCanvases();
    renderCenterReadyCanvas();
    requestAnimationFrame(tick);
  }

  // Mobile view switcher (15.6" Center Console / Steering Wheel & Drive / All)
  function setMobileView(view) {
    document.body.classList.remove('mview-center', 'mview-drive', 'mview-all');
    document.body.classList.add(`mview-${view}`);
    document.querySelectorAll('#mobileNav .m-tab').forEach(b => {
      b.classList.toggle('on', b.dataset.mview === view);
    });
  }
  document.querySelectorAll('#mobileNav .m-tab').forEach(b => {
    b.onclick = () => setMobileView(b.dataset.mview);
  });
  document.querySelectorAll('#mobileGearRow .mg-btn').forEach(b => {
    b.onclick = () => setGear(b.dataset.mgear);
  });
  setMobileView('center');

  // Initial render
  updateSystemStrip();
  updateBottomBar();
  renderCenterTheme();
  requestAnimationFrame(tick);
})();
