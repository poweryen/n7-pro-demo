/**
 * n7 Pro × GT6 WebAudio Sound Engine
 * - 6 Physical Waveguide-inspired Supercar Exhaust Synthesizers (real-time throttle & speed response)
 * - Built-in Lock / Unlock AVAS Chime (with Night Volume mode)
 * - Turn Signal Relay Click
 * - Boot Welcome Stereo Chimes (T8 / T8+ / T8-Air / S2 / S4) & READY Startup Chime
 * - Full-gear AVAS Voice Broadcast via Web Speech API (zh-TW)
 */
window.N7Audio = (() => {
  let ctx = null;
  let engineNodes = null;
  let engineActive = false;
  let currentPreset = 0;

  const SUPERCAR_PRESETS = [
    { id: 'gt3rs', name: '911 GT3 RS', desc: '水平對臥六缸 · 高轉嘶吼', baseHz: 52, mult: [1, 1.5, 2.0, 3.0, 4.5], type: 'sawtooth', filterHz: 950, redline: 9000 },
    { id: 'svj', name: 'Aventador SVJ', desc: '自然進氣 V12 · 高頻交響', baseHz: 60, mult: [1, 2.0, 3.0, 4.0, 6.0], type: 'sawtooth', filterHz: 1350, redline: 8500 },
    { id: 'sto', name: 'Huracán STO', desc: 'V10 賽道排氣 · 銳利拉轉', baseHz: 56, mult: [1, 1.66, 2.5, 3.33, 5.0], type: 'sawtooth', filterHz: 1180, redline: 8500 },
    { id: '765lt', name: 'McLaren 765LT', desc: '平面曲軸 V8TT · 低沉爆裂', baseHz: 46, mult: [1, 2.0, 2.5, 4.0, 5.0], type: 'square', filterHz: 820, redline: 8200 },
    { id: 'temerario', name: 'Temerario', desc: '萬轉 V8TT · 極致高轉延伸', baseHz: 58, mult: [1, 2.0, 3.0, 4.0, 5.5], type: 'sawtooth', filterHz: 1450, redline: 10000 },
    { id: 'turbos', name: '911 Turbo S', desc: '水平六缸渦輪 · 飽滿渾厚', baseHz: 44, mult: [1, 1.5, 2.0, 3.0, 3.5], type: 'triangle', filterHz: 760, redline: 7200 },
  ];

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function startEngine(presetIdx) {
    const c = ensureCtx();
    if (!c) return;
    stopEngine();
    currentPreset = presetIdx % SUPERCAR_PRESETS.length;
    const p = SUPERCAR_PRESETS[currentPreset];

    const master = c.createGain();
    master.gain.value = 0.0001;

    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = p.filterHz;
    filter.Q.value = 3.2;

    const shaper = c.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;

    const oscs = p.mult.map((m, idx) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = idx === 0 ? 'triangle' : p.type;
      o.frequency.value = p.baseHz * m;
      g.gain.value = idx === 0 ? 0.45 : (0.28 / (idx + 0.5));
      o.connect(g);
      g.connect(shaper);
      o.start();
      return { o, g, m };
    });

    shaper.connect(filter);
    filter.connect(master);
    master.connect(c.destination);
    engineNodes = { oscs, filter, master, p };
    engineActive = true;
  }

  function stopEngine() {
    if (!engineNodes) return;
    try {
      const now = ctx.currentTime;
      engineNodes.master.gain.setTargetAtTime(0.0001, now, 0.04);
      const old = engineNodes;
      setTimeout(() => {
        old.oscs.forEach(({ o }) => { try { o.stop(); o.disconnect(); } catch (_) {} });
        try { old.master.disconnect(); } catch (_) {}
      }, 150);
    } catch (_) {}
    engineNodes = null;
    engineActive = false;
  }

  function updateEngine(rpmK, throttle, cabinOn, avasOn, volumePct) {
    const anyOn = cabinOn || avasOn;
    if (!anyOn) {
      if (engineActive) stopEngine();
      return;
    }
    if (!engineActive) startEngine(currentPreset);
    if (!engineNodes || !ctx) return;
    const now = ctx.currentTime;
    const p = engineNodes.p;
    const ratio = 0.75 + (rpmK / 7.5) * 3.1;
    engineNodes.oscs.forEach(({ o, m }) => {
      o.frequency.setTargetAtTime(Math.max(28, p.baseHz * m * ratio), now, 0.05);
    });
    const cutoff = p.filterHz * (0.45 + throttle * 1.15 + (rpmK / 8.0) * 0.9);
    engineNodes.filter.frequency.setTargetAtTime(Math.min(4800, cutoff), now, 0.06);
    const volScale = (cabinOn && avasOn) ? 0.12 : 0.08;
    const vol = volScale * (0.4 + throttle * 0.6) * (volumePct / 100);
    engineNodes.master.gain.setTargetAtTime(Math.max(0.001, vol), now, 0.05);
  }

  function setPreset(idx, cabinOn, avasOn) {
    currentPreset = ((idx % SUPERCAR_PRESETS.length) + SUPERCAR_PRESETS.length) % SUPERCAR_PRESETS.length;
    if (cabinOn || avasOn) startEngine(currentPreset);
    return SUPERCAR_PRESETS[currentPreset];
  }

  function playTone(freqs, dur = 0.12, gainVal = 0.12, type = 'sine', stagger = 0.08) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    freqs.forEach((f, idx) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, now + idx * stagger);
      g.gain.setValueAtTime(0.0001, now + idx * stagger);
      g.gain.exponentialRampToValueAtTime(gainVal, now + idx * stagger + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * stagger + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(now + idx * stagger);
      o.stop(now + idx * stagger + dur + 0.04);
    });
  }

  function playLockSound(locked, nightMode = false) {
    const vol = nightMode ? 0.05 : 0.14;
    if (locked) {
      playTone([880, 1318.5], 0.14, vol, 'triangle', 0.085);
    } else {
      playTone([659.25, 880, 1174.66], 0.15, vol, 'triangle', 0.075);
    }
  }

  function playTurnClick(high) {
    playTone([high ? 620 : 480], 0.025, 0.045, 'square', 0);
  }

  function playWelcome(soundId = 'T8') {
    const map = {
      'T8': [220, 329.6, 440, 659.2, 880],
      'T8+': [196, 293.6, 392, 587.3, 784, 1174.6],
      'T8-Air': [329.6, 493.8, 659.2, 987.7],
      'S2': [146.8, 220, 293.6, 440, 587.3],
      'S4': [261.6, 392, 523.2, 659.2, 784],
    };
    playTone(map[soundId] || map['T8'], 0.45, 0.11, 'sine', 0.11);
  }

  function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function playReadySound(mode = 'R1') {
    if (mode === 'OFF') return;
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;

    if (mode === 'R1') {
      // R1 光能展開: rising filtered noise sweep + 65.4Hz sub + bright ascending chord + high bell
      const bufLen = Math.floor(c.sampleRate * 1.5);
      const buf = c.createBuffer(1, bufLen, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
      const noise = c.createBufferSource();
      noise.buffer = buf;
      const flt = c.createBiquadFilter();
      flt.type = 'bandpass';
      flt.Q.value = 1.4;
      flt.frequency.setValueAtTime(260, now);
      flt.frequency.exponentialRampToValueAtTime(4200, now + 1.15);
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.09, now + 0.95);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 1.48);
      noise.connect(flt); flt.connect(ng); ng.connect(c.destination);
      noise.start(now); noise.stop(now + 1.52);

      playTone([65.4], 0.65, 0.14, 'sine', 0);
      const chord = [62, 69, 74, 78, 81, 86].map(midiHz);
      chord.forEach((f, idx) => {
        const t0 = now + 0.36 + idx * 0.085;
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.075, t0 + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.25);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t0 + 1.3);
      });
      setTimeout(() => playTone([midiHz(90)], 0.75, 0.08, 'sine', 0), 920);
    } else if (mode === 'R2') {
      // R2 清亮雙音: two clear bell notes a fifth apart (D5 -> A5 + warm D4)
      playTone([midiHz(74)], 0.75, 0.14, 'sine', 0);
      setTimeout(() => playTone([midiHz(81), midiHz(62)], 1.0, 0.13, 'triangle', 0), 210);
    } else if (mode === 'R3') {
      // R3 低沉脈衝: two deep heartbeat pulses + soft A-major pad
      [0, 0.40].forEach((dt, idx) => {
        const t0 = now + dt;
        [55, 82.5, 110].forEach((f, j) => {
          const o = c.createOscillator();
          const g = c.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(f, t0);
          const pk = (idx === 0 ? 0.12 : 0.16) / (j + 1);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(pk, t0 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.30);
          o.connect(g); g.connect(c.destination);
          o.start(t0); o.stop(t0 + 0.34);
        });
      });
      [57, 64, 69, 73, 81].map(midiHz).forEach((f, idx) => {
        const t0 = now + 0.52 + idx * 0.05;
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.055, t0 + 0.10);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.05);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t0 + 1.1);
      });
    }
  }

  function playReadyChime() { playReadySound('R1'); }

  function playAegisBeep() {
    playTone([1568, 1568], 0.09, 0.09, 'sine', 0.12);
  }

  function speakAvas(text) {
    if (!text) return false;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-TW';
      u.rate = 1.02;
      window.speechSynthesis.speak(u);
      return true;
    }
    return false;
  }

  return {
    SUPERCAR_PRESETS,
    updateEngine,
    stopEngine,
    setPreset,
    playLockSound,
    playTurnClick,
    playWelcome,
    playReadyChime,
    playReadySound,
    playAegisBeep,
    speakAvas,
  };
})();
