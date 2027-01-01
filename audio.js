/**
 * n7 Pro × GT6 WebAudio Sound Engine (1:1 Port of Real APK SupercarWaveguideDsp.kt + EngineSynthDsp.kt + EngineSoundController.kt!)
 *
 * - 6 Physical Multi-Cylinder Waveguide Supercars (911 GT3 RS, Aventador SVJ, Huracán STO,
 *   McLaren 765LT, Temerario, 911 Turbo S) ported 1:1 from `SupercarWaveguideDsp.kt` / `EngineSynthDsp.kt`
 *   (MIT-licensed `supercar-engine-sound`, Copyright (c) 2026 Justin Gaudelli).
 * - Exact `inferredThrottle` from `EngineSynthDsp.kt` so dragging the speed slider shifts cleanly
 *   through D1 -> D2 -> D3 -> D4 -> D5 -> D6 instead of getting stuck at redline in D1!
 * - Exact `EngineSoundController.kt` 2.0x cabin makeup gain + fast dynamic peak limiter + soft-clipper,
 *   and AVAS 220 Hz HPF + harmonic exciter when exterior AVAS is active.
 * - Exact 9-second APK `triggerDemo()` curve (idle -> P-gear revs -> D-gear 0-155 km/h upshifts -> decel pops).
 */
window.N7Audio = (() => {
  'use strict';

  let ctx = null;
  let workletReady = false;
  let workletLoading = null;
  let engineNode = null;     // AudioWorkletNode or ScriptProcessorNode
  let engineGain = null;
  let engineActive = false;
  let currentPreset = 0;
  let acousticMode = 'street'; // 'street' | 'track' | 'cabin'
  let liveState = {
    rpm: 900,
    virtualGear: 1,
    gear: 'P',
    speedKmh: 0,
    throttle: 0,
    boost: 0,
    crackle: false,
    bov: false,
    demoActive: false,
    active: false,
  };

  const SUPERCAR_PRESETS = [
    { id: 'gt3rs',     name: '911 GT3 RS（水平六缸）',   desc: '4.0L 自然進氣 9,000 轉 · 7 速 PDK 物理波導', redline: 9000 },
    { id: 'svj',       name: 'Aventador SVJ（V12）',    desc: '6.5L 自然進氣 V12 8,700 轉 · 暴力 ISR 換檔', redline: 8700 },
    { id: 'sto',       name: 'Huracán STO（V10）',      desc: '5.2L 自然進氣 V10 8,500 轉 · 高頻撕裂聲浪',  redline: 8500 },
    { id: '765lt',     name: 'McLaren 765LT（V8TT）',   desc: '4.0L 平面曲軸雙渦輪 · 迷人渦輪洩壓喘息',     redline: 8500 },
    { id: 'temerario', name: 'Temerario（萬轉 V8TT）',  desc: '4.0L 平面 V8 雙渦輪 · 10,000 轉高亢咆哮',    redline: 10000 },
    { id: 'turbos',    name: '911 Turbo S（六缸渦輪）',  desc: '3.7L 水平六缸雙渦輪 7,200 轉 · 低沉厚實',     redline: 7200 },
  ];

  // ==================== 1:1 PORT OF SupercarWaveguideDsp.kt + EngineSynthDsp.kt + EngineSoundController.kt ====================
  function createWaveguideDspSource() {
    return `
      const TWO_PI = Math.PI * 2;
      const DEG = Math.PI / 180;
      const TINY = 1e-15;
      const ANTI_DENORMAL = 1e-20;

      const R_RASP = 0, R_FLAP = 1, R_HOLLOW = 2, R_INTAKE = 3, R_TURB = 4,
            R_S3C = 5, R_S3S = 6, R_S6C = 7, R_S6S = 8, R_S15C = 9, R_S15S = 10,
            R_WHINE = 11, R_WOBBLE = 12, R_DSCALE = 13, R_TWHINE = 14, R_TWHOOSH = 15, R_MECH0 = 16;

      function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
      function lerp(a, b, t) { return a + (b - a) * t; }
      function smoothstep(x, lo, hi) {
        const t = clamp((x - lo) / (hi - lo), 0, 1);
        return t * t * (3 - 2 * t);
      }
      function onePoleCoef(tauS, sr) { return tauS <= 0 ? 1 : 1 - Math.exp(-1 / (tauS * sr)); }
      function decayCoef(tauS, sr) { return Math.exp(-1 / (tauS * sr)); }
      function ceilingClip(x) {
        const ceiling = 0.891, k = 0.75 * ceiling, span = ceiling - k;
        const a = Math.abs(x);
        const y = a <= k ? a : k + span * Math.tanh((a - k) / span);
        const clipped = y < ceiling ? y : ceiling;
        return x < 0 ? -clipped : clipped;
      }
      function softLimit(x, knee, ceiling) {
        const a = Math.abs(x);
        if (a <= knee) return x;
        const span = ceiling - knee;
        const y = knee + span * Math.tanh((a - knee) / span);
        return x < 0 ? -y : y;
      }

      const DEFAULT_TURBO = {
        spoolLo: 1800, spoolHi: 4200, spoolTauS: 0.45, dumpTauS: 0.12,
        shaftUpTauS: 0.50, shaftDownTauS: 1.40, shaftIdle: 0.12, torqueLag: 0.35, cutDump: 0.50,
        whineHzLo: 2400, whineHzHi: 7200, whineLevel: 0.018, whineH2: 0.22, whineLoadMin: 0.35,
        whooshHzLo: 900, whooshHzHi: 3200, whooshQ: 1.1, whooshLevel: 0.09,
        bovArmLoad: 0.50, bovArmBoost: 0.35, bovLiftLoad: 0.15, bovLevel: 0.70,
        bovAttackS: 0.004, bovDecayS: 0.20, bovHzStart: 3400, bovHzEnd: 1400, bovQ: 1.4,
        bovFlutter: 0.55, bovFlutterHz: 17.0, bovShiftGain: 0.45, bovDump: 0.60, bovMinIntervalS: 0.35,
      };
      function makeTurbo(o) { return Object.assign({}, DEFAULT_TURBO, o); }

      const DEFAULT_SPEC = {
        idleWobbleRpm: 14, freeRevRiseRpmPerS: 14000, freeRevFallRpmPerS: 7000,
        crankS: 0.75, flareRpm: 2500, flareRiseS: 0.35,
        upshiftCutS: 0.07, aggUpshiftCutS: 0.10, aggUpshiftBang: 0.75,
        imbTimingDeg: 2.5, imbGainLo: 0.15, imbGainHi: 0.08, lumpSigmaLo: 0.10,
        decayFracLo: 0.30, decayFracHi: 0.20, turbulence: 0.30, turbulenceOffLoad: 0.30,
        headerA: { delayS: 0.0024, feedback: 0.40, lpHz: 5000 },
        headerB: { delayS: 0.0026, feedback: 0.40, lpHz: 5000 },
        mainPipe: { delayS: 0.0062, feedback: 0.30, lpHz: 2500 },
        flapMixClosed: 0.75, flapMixOpen: 0.25,
        exLpBaseHz: 700, exLpPerRpmHz: 0.55, exLpMaxHz: 7500,
        raspDrive: 5.0, raspLevel: 0.32, raspHpHz: 1400,
        intakeTonal: 1.0, intakeNoise: 0.35, howlHzLo: 950, howlHzHi: 1250, howlGain: 0.70, intakeGain: 0.60,
        mechOrders: [6, 9, 12, 18],
        mechAmpLo: [0.006, 0.004, 0.003, 0.0015],
        mechAmpHi: [0.020, 0.018, 0.014, 0.010],
        overrunGainMin: 0.45, overrunGainMax: 0.95, overrunProbBase: 0.006, overrunBurstProb: 0.20, overrunWindowS: 1.8,
        twoStepBangGain: 1.25, turbo: null,
      };
      function makeSpec(o) { return Object.assign({}, DEFAULT_SPEC, o); }

      const FLAT_SIX = [1, 6, 2, 4, 3, 5];
      const FLAT_PLANE_V8 = [1, 5, 3, 7, 4, 8, 2, 6];
      const V10 = [1, 6, 5, 10, 2, 7, 3, 8, 4, 9];
      const V12 = [1, 7, 4, 10, 2, 8, 6, 12, 3, 9, 5, 11];

      const SPECS = {
        gt3rs: makeSpec({
          id: 'gt3rs', redlineRpm: 9000, idleRpm: 900,
          gearRatios: [3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84], finalDrive: 4.27, tireCircumferenceM: 2.238,
          firingOrder: FLAT_SIX, bankBFirstCylinder: 4,
        }),
        svj: makeSpec({
          id: 'svj', redlineRpm: 8700, idleRpm: 1000, idleWobbleRpm: 18,
          freeRevRiseRpmPerS: 11000, freeRevFallRpmPerS: 6000, crankS: 0.90, flareRpm: 3200, flareRiseS: 0.40,
          gearRatios: [3.91, 2.44, 1.81, 1.46, 1.19, 0.97, 0.89], finalDrive: 2.86, tireCircumferenceM: 2.17,
          upshiftCutS: 0.10, aggUpshiftCutS: 0.13, aggUpshiftBang: 0.95,
          firingOrder: V12, bankBFirstCylinder: 7,
          imbTimingDeg: 1.6, imbGainLo: 0.10, imbGainHi: 0.05, lumpSigmaLo: 0.06, decayFracLo: 0.34, decayFracHi: 0.24,
          headerA: { delayS: 0.0029, feedback: 0.42, lpHz: 5500 },
          headerB: { delayS: 0.0031, feedback: 0.42, lpHz: 5500 },
          mainPipe: { delayS: 0.0052, feedback: 0.28, lpHz: 3000 },
          flapMixClosed: 0.65, flapMixOpen: 0.15, exLpBaseHz: 900, exLpPerRpmHz: 0.65, exLpMaxHz: 8500,
          raspDrive: 6.0, raspLevel: 0.42, raspHpHz: 1600,
          howlHzLo: 1050, howlHzHi: 1500, howlGain: 0.85, intakeGain: 0.70,
          mechOrders: [6, 12, 18, 24], mechAmpLo: [0.005, 0.003, 0.002, 0.001], mechAmpHi: [0.016, 0.014, 0.010, 0.008],
          overrunGainMin: 0.60, overrunGainMax: 1.15, overrunBurstProb: 0.35, overrunWindowS: 2.2,
        }),
        sto: makeSpec({
          id: 'sto', redlineRpm: 8500, idleRpm: 1000, idleWobbleRpm: 20, flareRpm: 3000,
          gearRatios: [3.13, 2.59, 1.96, 1.52, 1.20, 0.98, 0.81], finalDrive: 3.40, tireCircumferenceM: 2.14,
          firingOrder: V10, bankBFirstCylinder: 6, imbTimingDeg: 2.2, imbGainLo: 0.14, imbGainHi: 0.07,
          headerA: { delayS: 0.0026, feedback: 0.44, lpHz: 5500 },
          headerB: { delayS: 0.0028, feedback: 0.44, lpHz: 5500 },
          mainPipe: { delayS: 0.0042, feedback: 0.26, lpHz: 3200 },
          flapMixClosed: 0.60, flapMixOpen: 0.12, exLpBaseHz: 850, exLpPerRpmHz: 0.70, exLpMaxHz: 8500,
          raspDrive: 7.0, raspLevel: 0.46, raspHpHz: 1500,
          howlHzLo: 1000, howlHzHi: 1400, howlGain: 0.80, intakeGain: 0.65,
          mechOrders: [5, 10, 15, 20], mechAmpLo: [0.006, 0.004, 0.003, 0.0015], mechAmpHi: [0.018, 0.016, 0.012, 0.009],
          overrunGainMin: 0.60, overrunGainMax: 1.05, overrunBurstProb: 0.40, overrunWindowS: 2.4, twoStepBangGain: 1.40,
        }),
        '765lt': makeSpec({
          id: '765lt', redlineRpm: 8500, idleRpm: 950, flareRpm: 2400,
          gearRatios: [3.98, 2.61, 1.91, 1.48, 1.16, 0.99, 0.84], finalDrive: 3.60, tireCircumferenceM: 2.11,
          firingOrder: FLAT_PLANE_V8, bankBFirstCylinder: 5, turbulence: 0.42, turbulenceOffLoad: 0.40,
          headerA: { delayS: 0.0021, feedback: 0.34, lpHz: 4200 },
          headerB: { delayS: 0.0023, feedback: 0.34, lpHz: 4200 },
          mainPipe: { delayS: 0.0048, feedback: 0.30, lpHz: 2400 },
          flapMixClosed: 0.60, flapMixOpen: 0.20, exLpBaseHz: 600, exLpPerRpmHz: 0.45, exLpMaxHz: 6500,
          raspDrive: 4.0, raspLevel: 0.20, intakeTonal: 0.50, intakeNoise: 0.60, howlGain: 0.35,
          mechOrders: [4, 8, 12, 16], overrunGainMin: 0.45, overrunGainMax: 0.95, overrunBurstProb: 0.30,
          turbo: makeTurbo({
            spoolLo: 2500, spoolHi: 5000, spoolTauS: 0.55, torqueLag: 0.45,
            whooshLevel: 0.13, bovLevel: 0.90, bovFlutter: 0.75, bovFlutterHz: 15.0, bovDecayS: 0.26,
          }),
        }),
        temerario: makeSpec({
          id: 'temerario', redlineRpm: 10000, idleRpm: 1050,
          freeRevRiseRpmPerS: 16000, freeRevFallRpmPerS: 8000, flareRpm: 2800,
          gearRatios: [3.33, 2.55, 2.02, 1.66, 1.40, 1.20, 1.06, 0.95], finalDrive: 3.90, tireCircumferenceM: 2.22,
          firingOrder: FLAT_PLANE_V8, bankBFirstCylinder: 5, imbTimingDeg: 2.0, imbGainLo: 0.12, imbGainHi: 0.06,
          turbulence: 0.38,
          headerA: { delayS: 0.0022, feedback: 0.36, lpHz: 4500 },
          headerB: { delayS: 0.0024, feedback: 0.36, lpHz: 4500 },
          mainPipe: { delayS: 0.0058, feedback: 0.30, lpHz: 2600 },
          exLpBaseHz: 650, exLpPerRpmHz: 0.50, exLpMaxHz: 7000, raspLevel: 0.26,
          intakeTonal: 0.60, intakeNoise: 0.50, howlGain: 0.40, mechOrders: [4, 8, 12, 16],
          overrunGainMin: 0.40, overrunGainMax: 0.85,
          turbo: makeTurbo({
            spoolLo: 2200, spoolHi: 4500, spoolTauS: 0.25, torqueLag: 0.20,
            whineHzHi: 7800, bovFlutter: 0.35, bovLevel: 0.55,
          }),
        }),
        turbos: makeSpec({
          id: 'turbos', redlineRpm: 7200, idleRpm: 850,
          freeRevRiseRpmPerS: 9000, freeRevFallRpmPerS: 5000, flareRpm: 2000,
          gearRatios: [4.89, 3.17, 2.15, 1.56, 1.18, 0.93, 0.76, 0.62], finalDrive: 3.05, tireCircumferenceM: 2.20,
          firingOrder: FLAT_SIX, bankBFirstCylinder: 4, turbulence: 0.40,
          flapMixClosed: 0.85, flapMixOpen: 0.45, exLpBaseHz: 550, exLpPerRpmHz: 0.50, exLpMaxHz: 5500,
          raspDrive: 3.0, raspLevel: 0.12, intakeTonal: 0.50, intakeNoise: 0.55, howlGain: 0.30,
          overrunGainMin: 0.30, overrunGainMax: 0.60, overrunProbBase: 0.003,
          turbo: makeTurbo({ spoolLo: 1600, spoolHi: 3600, spoolTauS: 0.40, bovFlutter: 0.20, bovLevel: 0.60 }),
        }),
      };

      class Comb {
        constructor(delayS, g, lpHz, sr, minScale = 1.0) {
          this.base = Math.max(1, delayS * sr);
          this.len = Math.floor(this.base) + 4;
          this.buf = new Float64Array(this.len);
          this.w = 0; this.g = g;
          this.c = 1 - Math.exp(-TWO_PI * lpHz / sr);
          this.lp = 0;
          this.minD = Math.max(1, this.base * minScale);
        }
        reset() { this.buf.fill(0); this.w = 0; this.lp = 0; }
        tick(x, scale = 1.0) {
          let d = this.base * scale;
          if (d < this.minD) d = this.minD;
          const di = d | 0, f = d - di;
          let i0 = this.w - di; if (i0 < 0) i0 += this.len;
          let i1 = i0 - 1; if (i1 < 0) i1 += this.len;
          const v = this.buf[i0] + f * (this.buf[i1] - this.buf[i0]);
          this.lp += this.c * (v - this.lp) + ANTI_DENORMAL;
          const y = x + this.g * this.lp;
          this.buf[this.w] = y;
          if (++this.w >= this.len) this.w = 0;
          return y;
        }
      }

      class Svf {
        constructor() { this.ic1 = 0; this.ic2 = 0; this.a1 = 0; this.a2 = 0; this.a3 = 0; this.k = 1; this.band = 0; }
        reset() { this.ic1 = 0; this.ic2 = 0; this.band = 0; }
        set(hz, q, sr) {
          const g = Math.tan(Math.PI * clamp(hz, 10, sr * 0.45) / sr);
          this.k = 1 / q;
          this.a1 = 1 / (1 + g * (g + this.k));
          this.a2 = g * this.a1;
          this.a3 = g * this.a2;
        }
        copyFrom(o) { this.k = o.k; this.a1 = o.a1; this.a2 = o.a2; this.a3 = o.a3; }
        tick(x) {
          const v3 = x + ANTI_DENORMAL - this.ic2;
          const v1 = this.a1 * this.ic1 + this.a2 * v3;
          const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
          this.ic1 = 2 * v1 - this.ic1;
          this.ic2 = 2 * v2 - this.ic2;
          this.band = v1;
          return v2;
        }
        bp(x) { this.tick(x); return this.k * this.band; }
      }

      class DcBlock {
        constructor(r) { this.r = r; this.x1 = 0; this.y1 = 0; }
        reset() { this.x1 = 0; this.y1 = 0; }
        tick(x) {
          let y = x - this.x1 + this.r * this.y1;
          if (y < TINY && y > -TINY) y = 0;
          this.x1 = x; this.y1 = y; return y;
        }
      }

      class Env {
        constructor() { this.s0 = 0; this.s1 = 0; this.s2 = 0; this.k0 = 0; this.k1 = 0; this.k2 = 0; this.ka = 0; }
        reset() { this.s0 = 0; this.s1 = 0; this.s2 = 0; }
        set(kd, ka) { this.k0 = kd; this.ka = ka; this.k1 = kd * ka; this.k2 = kd * ka * ka; }
        add(amp, frac) {
          const f0 = Math.pow(this.k0, frac), fa = Math.pow(this.ka, frac);
          this.s0 += amp * f0; this.s1 += amp * f0 * fa; this.s2 += amp * f0 * fa * fa;
        }
        decay() {
          this.s0 *= this.k0; this.s1 *= this.k1; this.s2 *= this.k2;
          if (this.s0 < TINY && this.s0 > -TINY) { this.s0 = 0; this.s1 = 0; this.s2 = 0; }
        }
        value() { return this.s0 - 2 * this.s1 + this.s2; }
      }

      class StereoBiquad {
        constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1L = 0; this.z2L = 0; this.z1R = 0; this.z2R = 0; }
        reset() { this.z1L = 0; this.z2L = 0; this.z1R = 0; this.z2R = 0; }
        setHighpass(hz, q, sr) {
          const w0 = TWO_PI * clamp(hz, 10, sr * 0.45) / sr, c = Math.cos(w0), alpha = Math.sin(w0) / (2 * q), a0 = 1 + alpha;
          this.b0 = (1 + c) * 0.5 / a0; this.b1 = -(1 + c) / a0; this.b2 = (1 + c) * 0.5 / a0;
          this.a1 = -2 * c / a0; this.a2 = (1 - alpha) / a0;
        }
        setLowpass(hz, q, sr) {
          const w0 = TWO_PI * clamp(hz, 40, sr * 0.46) / sr, c = Math.cos(w0), alpha = Math.sin(w0) / (2 * q), a0 = 1 + alpha;
          this.b0 = (1 - c) * 0.5 / a0; this.b1 = (1 - c) / a0; this.b2 = (1 - c) * 0.5 / a0;
          this.a1 = -2 * c / a0; this.a2 = (1 - alpha) / a0;
        }
        setPeaking(hz, q, gainDb, sr) {
          const a = Math.pow(10, gainDb / 40), w0 = TWO_PI * clamp(hz, 20, sr * 0.45) / sr, c = Math.cos(w0), alpha = Math.sin(w0) / (2 * q), a0 = 1 + alpha / a;
          this.b0 = (1 + alpha * a) / a0; this.b1 = -2 * c / a0; this.b2 = (1 - alpha * a) / a0;
          this.a1 = -2 * c / a0; this.a2 = (1 - alpha / a) / a0;
        }
        setLowShelf(hz, gainDb, sr) {
          const a = Math.pow(10, gainDb / 40), w0 = TWO_PI * clamp(hz, 20, sr * 0.45) / sr, c = Math.cos(w0), s = Math.sin(w0);
          const beta = Math.sqrt(a) * Math.SQRT2 * s, a0 = (a + 1) + (a - 1) * c + beta;
          this.b0 = a * ((a + 1) - (a - 1) * c + beta) / a0;
          this.b1 = 2 * a * ((a - 1) - (a + 1) * c) / a0;
          this.b2 = a * ((a + 1) - (a - 1) * c - beta) / a0;
          this.a1 = -2 * ((a - 1) + (a + 1) * c) / a0;
          this.a2 = ((a + 1) + (a - 1) * c - beta) / a0;
        }
        setHighShelf(hz, gainDb, sr) {
          const a = Math.pow(10, gainDb / 40), w0 = TWO_PI * clamp(hz, 100, sr * 0.45) / sr, c = Math.cos(w0), s = Math.sin(w0);
          const beta = Math.sqrt(a) * Math.SQRT2 * s, a0 = (a + 1) - (a - 1) * c + beta;
          this.b0 = a * ((a + 1) + (a - 1) * c + beta) / a0;
          this.b1 = -2 * a * ((a - 1) + (a + 1) * c) / a0;
          this.b2 = a * ((a + 1) + (a - 1) * c - beta) / a0;
          this.a1 = 2 * ((a - 1) - (a + 1) * c) / a0;
          this.a2 = ((a + 1) - (a - 1) * c - beta) / a0;
        }
        tickL(x) { const y = this.b0 * x + this.z1L; this.z1L = this.b1 * x - this.a1 * y + this.z2L; this.z2L = this.b2 * x - this.a2 * y; return y; }
        tickR(x) { const y = this.b0 * x + this.z1R; this.z1R = this.b1 * x - this.a1 * y + this.z2R; this.z2R = this.b2 * x - this.a2 * y; return y; }
      }

      class SupercarWaveguideDsp {
        constructor(profileId, sr, seed = 0x911) {
          this.profileId = profileId;
          this.spec = SPECS[profileId] || SPECS.gt3rs;
          this.sr = sr;
          const s = this.spec;
          this.kRed = s.redlineRpm / 9000;
          this.nCyl = s.firingOrder.length;
          this.perSlot = 6 / this.nCyl;
          this.slotDeg = 720 / this.nCyl;
          this.bo = this.nCyl / 4;

          this.flapOpenLo = 3000 * this.kRed;
          this.flapOpenHi = 5500 * this.kRed;
          this.flapBump1Rpm = 3000 * this.kRed;
          this.flapBump2Rpm = 5500 * this.kRed;
          this.overrunMinRpm = 4200 * this.kRed;
          this.overrunFullRpm = 6000 * this.kRed;
          this.overrunProbBase = s.overrunProbBase * this.perSlot;
          this.overrunProbPerRpm = 0.02 * this.perSlot;
          this.twoStepBangProb = 0.4 * this.perSlot;
          this.raspStartRpm = 6200 * this.kRed;
          this.raspFullRpm = s.redlineRpm;

          this.noiseState = (Math.imul(seed, 2654435761) | 0) || 1;
          this.randState = ((Math.imul(seed, 40503) + 0x5bd1e995) | 0) || 7;

          this.aRpm = onePoleCoef(0.006, sr);
          this.aLoad = onePoleCoef(0.020, sr);
          this.aCut = onePoleCoef(0.002, sr);
          this.aComb = onePoleCoef(0.012, sr);
          this.aStart = onePoleCoef(0.020, sr);

          this.cylOfSlot = s.firingOrder.slice();
          this.bankOfCyl = new Int32Array(this.nCyl + 1);
          this.imbDeg = new Float64Array(this.nCyl + 1);
          this.imbUnit = new Float64Array(this.nCyl + 1);
          this.bankGain = new Float64Array(this.nCyl + 1);
          for (let c = 1; c <= this.nCyl; c++) {
            this.bankOfCyl[c] = c >= s.bankBFirstCylinder ? 1 : 0;
            const bankB = this.bankOfCyl[c] === 1;
            this.imbDeg[c] = (this.rand() * 2 - 1) * s.imbTimingDeg + (bankB ? 3.0 : 0.0);
            this.imbUnit[c] = this.rand() * 2 - 1;
            this.bankGain[c] = bankB ? 0.86 : 1.0;
          }

          this.nOrders = s.mechOrders.length;
          this.mechPow = new Int32Array(this.nOrders);
          this.mechTrig = false;
          let maxM = 4;
          for (let i = 0; i < this.nOrders; i++) {
            const m = s.mechOrders[i] / this.bo;
            if (Math.abs(m - Math.round(m)) > 1e-9) this.mechTrig = true;
            this.mechPow[i] = Math.round(m);
            if (this.mechPow[i] > maxM) maxM = this.mechPow[i];
          }
          this.nPow = maxM + 1;
          this.powR = new Float64Array(this.nPow);
          this.powI = new Float64Array(this.nPow);

          this.envD = [new Env(), new Env()];
          this.envU = [new Env(), new Env()];
          this.envThump = new Env();
          this.envIntake = new Env();
          this.envPop = new Env();
          this.envBlat = new Env();
          this.envTick = new Env();
          this.envBov = new Env();

          this.nRamps = R_MECH0 + this.nOrders;
          this.rampCur = new Float64Array(this.nRamps);
          this.rampInc = new Float64Array(this.nRamps);
          this.rampTgt = new Float64Array(this.nRamps);
          this.aDScale = onePoleCoef(0.25, sr);

          const minScale = 1 / (1 + 0.15 * 1.2);
          this.hdrA = new Comb(s.headerA.delayS, s.headerA.feedback, s.headerA.lpHz, sr, minScale);
          this.hdrB = new Comb(s.headerB.delayS, s.headerB.feedback, s.headerB.lpHz, sr, minScale);
          this.mainPipe = new Comb(s.mainPipe.delayS, s.mainPipe.feedback, s.mainPipe.lpHz, sr, minScale);
          this.muf1 = new Comb(0.001, -0.35, 3000, sr);
          this.muf2 = new Comb(0.00135, 0.30, 3000, sr);
          this.tailL = new Comb(0.0008, 0.20, 8000, sr);
          this.tailR = new Comb(0.00113, 0.22, 7000, sr);
          this.exLp = new Svf();
          this.exLpSide = new Svf();
          this.dcPulseA = new DcBlock(0.998);
          this.dcPulseB = new DcBlock(0.998);
          this.dcEx = new DcBlock(0.999);
          this.dcExS = new DcBlock(0.999);
          this.dcIn = new DcBlock(0.999);
          this.dcInS = new DcBlock(0.999);
          this.dcMe = new DcBlock(0.999);
          this.turbC = 1 - Math.exp(-TWO_PI * 3000 / sr);
          this.turbNorm = 1 / Math.sqrt(this.turbC / (2 - this.turbC) / 3);
          this.raspHpC = 1 - Math.exp(-TWO_PI * s.raspHpHz / sr);
          this.raspLp = new Svf(); this.raspLp.set(8000, 0.5412, sr);
          this.raspLp2 = new Svf(); this.raspLp2.set(8000, 1.3066, sr);

          this.plenum = new Svf(); this.plenum.set(420, 3.0, sr);
          this.runner = new Svf();
          this.howl = new Svf();
          this.inSide = new Svf(); this.inSide.set(1200, 0.8, sr);
          this.inDirectC = 1 - Math.exp(-TWO_PI * 2500 / sr);
          this.tickBp = new Svf(); this.tickBp.set(6200, 2.5, sr);
          this.tickBp2 = new Svf(); this.tickBp2.set(6200, 2.5, sr);

          this.kA = decayCoef(0.00022, sr);
          this.uRare = 0.35;
          this.kIA = decayCoef(0.0008, sr);
          this.kPopA = decayCoef(0.0003, sr);

          this.turboCfg = s.turbo;
          this.whooshBp = new Svf();
          this.bovBp = new Svf();

          this.mixHp = new StereoBiquad(); this.mixHp.setHighpass(18, 0.7071, sr);
          this.mixBody = new StereoBiquad(); this.mixBody.setPeaking(150, 1.0, 3.0, sr);
          this.mixLowShelf = new StereoBiquad();
          this.mixHighShelf = new StereoBiquad();
          this.mixLowpass = new StereoBiquad();
          this.crackBp = new Svf(); this.crackBp.set(1600, 2.0, sr);

          this.envTick.set(decayCoef(0.0004, sr), decayCoef(0.0001, sr));
          this.envThump.set(decayCoef(0.012, sr), decayCoef(0.0015, sr));
          this.envBlat.set(decayCoef(0.004, sr), decayCoef(0.0008, sr));
          this.envPop.set(0.99, this.kPopA);
          if (this.turboCfg) {
            this.bovBp.set(this.turboCfg.bovHzStart, this.turboCfg.bovQ, sr);
            this.envBov.set(decayCoef(this.turboCfg.bovDecayS, sr), decayCoef(this.turboCfg.bovAttackS, sr));
          }
          this.reset();
        }

        reset() {
          this.initialized = false;
          this.rpmS = 0; this.loadS = 0; this.cutS = 0; this.combS = 0; this.startS = 0; this.twoS = 0;
          this.imbSpread = this.spec.imbGainLo;
          this.slotIdx = 0; this.slotBase = 0;
          this.nextFire = this.imbDeg[this.cylOfSlot[0]];
          this.theta = Math.min(0, this.nextFire) - 1;
          this.tickAngle = 1e9; this.lump = 0; this.lumpSigma = 0;
          this.resyncPhasor();
          this.envD[0].reset(); this.envD[1].reset(); this.envU[0].reset(); this.envU[1].reset();
          this.envThump.reset(); this.envIntake.reset(); this.envPop.reset(); this.envBlat.reset(); this.envTick.reset(); this.envBov.reset();
          this.popCountdown = -1; this.popPendingAmp = 0; this.popPendingDecay = 0.99;
          this.burstLeft = 0; this.sinceBurst = 1e9;
          this.energy = 0; this.energyTarget = 0; this.armed = false; this.sinceLift = 1e9; this.wasLoaded = false;
          this.firstBlock = true; this.dScale = 1;
          this.hdrA.reset(); this.hdrB.reset(); this.mainPipe.reset(); this.muf1.reset(); this.muf2.reset(); this.tailL.reset(); this.tailR.reset();
          this.exLp.reset(); this.exLpSide.reset(); this.raspLp.reset(); this.raspLp2.reset();
          this.plenum.reset(); this.runner.reset(); this.howl.reset(); this.inSide.reset(); this.tickBp.reset(); this.tickBp2.reset();
          this.dcPulseA.reset(); this.dcPulseB.reset(); this.dcEx.reset(); this.dcExS.reset(); this.dcIn.reset(); this.dcInS.reset(); this.dcMe.reset();
          this.turbLp = 0; this.turbLp2 = 0; this.raspHpLp = 0; this.inDirect = 0; this.starterPhase = 0;
          this.boost = 0; this.shaft = 0; this.tPhase = 0; this.tInc = 0; this.bovArmed = false; this.sinceBov = 1e9; this.prevCut = 0;
          this.flPhase = 0; this.flInc = 0; this.bovPeak = 1e-9;
          this.pRe = 0; this.pIm = 0;
          this.mixHp.reset(); this.mixBody.reset(); this.mixLowShelf.reset(); this.mixHighShelf.reset(); this.mixLowpass.reset();
          this.compEnv = 0; this.smoothDrive = 1; this.lastAcousticMode = null; this.lastBassBoost = -1;
          this.barkEnv = 0; this.barkPhase = 0; this.barkLp = 0; this.crackEnv = 0;
        }

        triggerCatchBark() { this.barkEnv = 1.0; this.barkPhase = 0; }
        triggerShiftCrack(str = 1.0) { this.crackEnv = Math.max(this.crackEnv, clamp(str, 0.2, 1.4)); }
        isPopActive() { return this.envPop.value() > 0.05 || this.envBlat.value() > 0.05; }
        isBovActive() { return !!this.turboCfg && this.envBov.value() > 0.05; }

        rand() {
          let s = this.randState;
          s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
          this.randState = s | 0;
          return (s >>> 0) / 4294967296;
        }
        noise() {
          let s = this.noiseState;
          s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
          this.noiseState = s | 0;
          return (s >>> 0) / 2147483648 - 1;
        }
        gauss() { return (this.rand() + this.rand() + this.rand() - 1.5) * 2; }
        resyncPhasor() { const a = this.bo * this.theta * DEG; this.zr = Math.cos(a); this.zi = Math.sin(a); }

        addF(w, tau, g) {
          const d = 1 + w * w * tau * tau;
          this.pRe += g * tau / d;
          this.pIm -= g * w * tau * tau / d;
        }
        addG(w, tau, ta, g) {
          this.addF(w, tau, g);
          this.addF(w, 1 / (1 / tau + 1 / ta), -2 * g);
          this.addF(w, 1 / (1 / tau + 2 / ta), g);
        }
        pulseSpectrum(w, td, ta, tu, u) {
          this.pRe = 0; this.pIm = 0;
          this.addG(w, td, ta, 1 + u);
          this.addG(w, tu, ta, -u);
        }
        setRampPhasor(iRe, a) {
          const m = Math.hypot(this.pRe, this.pIm) || 1;
          this.rampTgt[iRe] = a * this.pRe / m;
          this.rampTgt[iRe + 1] = a * this.pIm / m;
        }

        updateTurbo(rpm, load, rpmN1, dt, turboScale) {
          const t = this.turboCfg;
          const avail = smoothstep(rpm, t.spoolLo, t.spoolHi);
          const target = load * avail * this.combS * (1 - t.cutDump * this.cutS);
          const tauB = target > this.boost ? t.spoolTauS : t.dumpTauS;
          this.boost += (target - this.boost) * (1 - Math.exp(-dt / tauB));
          const sTarget = Math.max(this.boost, t.shaftIdle * rpmN1 * this.combS);
          const tauS = sTarget > this.shaft ? t.shaftUpTauS : t.shaftDownTauS;
          this.shaft += (sTarget - this.shaft) * (1 - Math.exp(-dt / tauS));

          this.sinceBov += dt;
          if (load > t.bovArmLoad && this.boost > t.bovArmBoost) this.bovArmed = true;
          let g = 0;
          if (this.bovArmed && load < t.bovLiftLoad) { g = 1; this.bovArmed = false; }
          else if (this.prevCut < 0.5 && this.cutS >= 0.5 && this.boost > t.bovArmBoost * 0.6) { g = t.bovShiftGain; }
          this.prevCut = this.cutS;
          if (g > 0 && this.sinceBov > t.bovMinIntervalS && turboScale > 0.02) {
            const amp = t.bovLevel * g * clamp(this.boost / Math.max(t.bovArmBoost, 1e-3), 0, 1.6) * turboScale;
            this.envBov.add(amp, 0);
            this.bovPeak = Math.max(amp, 1e-9);
            this.boost *= (1 - t.bovDump);
            this.sinceBov = 0;
          }
          const bovNorm = clamp(this.envBov.s0 / this.bovPeak, 0, 1);
          this.bovBp.set(lerp(t.bovHzEnd, t.bovHzStart, bovNorm), t.bovQ, this.sr);
          this.flInc = TWO_PI * t.bovFlutterHz * (0.45 + 0.55 * bovNorm) / this.sr;
          this.tInc = TWO_PI * lerp(t.whineHzLo, t.whineHzHi, this.shaft) / this.sr;
          this.rampTgt[R_TWHINE] = t.whineLevel * Math.pow(this.shaft, 1.5) * (t.whineLoadMin + (1 - t.whineLoadMin) * load) * turboScale;
          this.whooshBp.set(lerp(t.whooshHzLo, t.whooshHzHi, this.shaft), t.whooshQ, this.sr);
          this.rampTgt[R_TWHOOSH] = t.whooshLevel * this.boost * turboScale;
        }

        updateBlock(blockFrames, raspScale, crackleScale, turboScale) {
          const sr = this.sr, s = this.spec, blockS = blockFrames / sr;
          const rpm = this.rpmS, load = this.loadS, red = s.redlineRpm;
          const rpmN = clamp(rpm / red, 0, 1.2), rpmN1 = clamp(rpmN, 0, 1);
          const fFire = rpm * this.nCyl / 120, period = fFire > 1 ? 1 / fFire : 1;
          const td = clamp(lerp(s.decayFracLo, s.decayFracHi, rpmN1) * period, 0.00035, 0.004);
          const ta = 0.00022, tu = td * 2.5;
          const kd = decayCoef(td, sr), ku = decayCoef(tu, sr);
          this.envD[0].set(kd, this.kA); this.envD[1].set(kd, this.kA);
          this.envU[0].set(ku, this.kA); this.envU[1].set(ku, this.kA);
          this.envIntake.set(decayCoef(td * 1.6, sr), this.kIA);

          if (this.turboCfg) this.updateTurbo(rpm, load, rpmN1, blockS, turboScale);
          else { this.boost = 0; this.rampTgt[R_TWHINE] = 0; this.rampTgt[R_TWHOOSH] = 0; }

          const idleFloor = 0.15 * (1 - smoothstep(rpm, 1500, 2300));
          const tl = this.turboCfg ? this.turboCfg.torqueLag : 0;
          const effLoad = Math.max(Math.max(load * (1 - tl + tl * this.boost), idleFloor), 0.05);
          const rpmGain = lerp(0.65, 1.0, rpmN1);
          this.pulseAmp = Math.pow(effLoad, 0.7) * rpmGain;
          this.fullAmp = rpmGain;

          this.jitDeg = lerp(0.7, 0.15, rpmN1);
          this.jitGain = lerp(0.10, 0.02, rpmN1);
          this.imbSpread = lerp(s.imbGainLo, s.imbGainHi, rpmN1);
          this.lumpSigma = lerp(s.lumpSigmaLo, 0.02, smoothstep(rpm, 1200, 3500));
          this.rampTgt[R_TURB] = s.turbulence + s.turbulenceOffLoad * (1 - load);

          const w3 = TWO_PI * fFire, s3 = lerp(0.40, 0.30, rpmN1);
          this.pulseSpectrum(w3, td, ta, tu, this.uRare);
          const m3 = 2 * Math.hypot(this.pRe, this.pIm) / period;
          this.setRampPhasor(R_S3C, s3 * m3);
          this.pulseSpectrum(2 * w3, td, ta, tu, this.uRare);
          const m6 = 2 * Math.hypot(this.pRe, this.pIm) / period;
          this.setRampPhasor(R_S6C, 0.35 * m6);
          this.pulseSpectrum(0.5 * w3, td, ta, tu, this.uRare);
          this.setRampPhasor(R_S15C, 0.16 * m3 * (1 + s3));
          this.aEnergy = onePoleCoef(Math.max(0.8 * period, 0.003), sr);

          const flapOpen = load * smoothstep(rpm, this.flapOpenLo, this.flapOpenHi);
          this.rampTgt[R_FLAP] = lerp(s.flapMixClosed, s.flapMixOpen, flapOpen);
          const fc = Math.min(s.exLpMaxHz, s.exLpBaseHz + s.exLpPerRpmHz * rpm * (0.35 + 0.65 * load));
          this.exLp.set(fc, 0.7, sr); this.exLpSide.copyFrom(this.exLp);
          this.rampTgt[R_HOLLOW] = 0.018 * (1 - load) * smoothstep(rpm, 1500, 3000);
          this.rampTgt[R_DSCALE] = 1 / (1 + 0.15 * load * rpmN);

          this.rampTgt[R_RASP] = s.raspLevel * raspScale * smoothstep(rpm, this.raspStartRpm, this.raspFullRpm) *
            (0.35 + 0.65 * load) * (1 - 0.6 * this.cutS);

          const lvl = 0.12 + 0.88 * load * Math.pow(rpmN1, 1.2);
          const bump = 1 + 0.25 * smoothstep(rpm, this.flapBump1Rpm - 300, this.flapBump1Rpm + 300) +
                           0.35 * smoothstep(rpm, this.flapBump2Rpm - 300, this.flapBump2Rpm + 300);
          this.rampTgt[R_INTAKE] = lvl * bump * s.intakeGain * smoothstep(rpm, 150, 600);
          this.runner.set(lerp(1700, 2150, rpmN1), 2.5, sr);
          this.howl.set(lerp(s.howlHzLo, s.howlHzHi, rpmN1), 2.0, sr);

          const presence = smoothstep(rpm, 0, 150), mr = Math.pow(rpmN1, 1.5);
          for (let i = 0; i < this.nOrders; i++) {
            this.rampTgt[R_MECH0 + i] = lerp(s.mechAmpLo[i], s.mechAmpHi[i], mr) * presence;
          }
          this.tickAmp = lerp(0.03, 0.05, rpmN1) * presence;

          if (load > 0.30) { this.wasLoaded = true; this.armed = false; }
          else if (this.wasLoaded && load < 0.08) { this.wasLoaded = false; this.armed = true; this.sinceLift = 0; }
          if (this.armed && crackleScale > 0.02) {
            this.sinceLift += blockS;
            const fade = Math.max(0, 1 - this.sinceLift / s.overrunWindowS);
            if (fade <= 0) this.armed = false;
            this.popProb = (this.overrunProbBase + this.overrunProbPerRpm * rpmN) * fade *
              smoothstep(rpm, this.overrunMinRpm, this.overrunFullRpm) * this.combS * (load < 0.08 ? 1 : 0) * clamp(crackleScale, 0, 2);
          } else { this.popProb = 0; }
          this.sinceBurst += blockS;

          this.thumpAmp = 0.45 * this.startS * (1 - this.combS);
          this.whineInc = rpm * 115 / 60 / sr;
          this.rampTgt[R_WHINE] = 0.05 * this.startS;
          this.rampTgt[R_WOBBLE] = 0.18 * this.startS * (1 - this.combS);

          for (let i = 0; i < this.nRamps; i++) {
            if (this.firstBlock) this.rampCur[i] = this.rampTgt[i];
            this.rampInc[i] = (this.rampTgt[i] - this.rampCur[i]) / blockFrames;
          }
          if (this.firstBlock) this.dScale = this.rampTgt[R_DSCALE];
          this.firstBlock = false;
        }

        schedulePop(delayS, gainMul = 1.0) {
          this.popCountdown = Math.round(delayS * this.sr);
          this.popPendingAmp = this.fullAmp * lerp(this.spec.overrunGainMin, this.spec.overrunGainMax, this.rand()) * gainMul;
          this.popPendingDecay = decayCoef(lerp(0.005, 0.014, this.rand()), this.sr);
        }

        fire(frac, crackleScale) {
          const slot = this.slotIdx, cyl = this.cylOfSlot[slot], bank = this.bankOfCyl[cyl];
          this.lump = 0.85 * this.lump + Math.sqrt(1 - 0.85 * 0.85) * this.lumpSigma * this.gauss();
          const cg = (1 + this.imbUnit[cyl] * this.imbSpread) * this.bankGain[cyl] *
            (1 + this.jitGain * this.gauss()) * Math.max(0, 1 + this.lump);
          let amp = this.pulseAmp * this.combS * cg;
          if (this.cutS > 0.001 && this.rand() < this.cutS) {
            const two = this.twoS;
            if (this.loadS > 0.3 && this.rand() < lerp(0.35, 0.80, two)) {
              this.envBlat.add(this.fullAmp * lerp(0.45, 0.90, two) * this.loadS * this.combS * cg, frac);
            }
            if (two > 0.01 && this.popCountdown < 0 && this.sinceBurst > 0.05 && this.rand() < this.twoStepBangProb * two) {
              this.schedulePop(lerp(0.004, 0.030, this.rand()), this.spec.twoStepBangGain * two * clamp(crackleScale, 0.2, 2.0));
              this.burstLeft = this.rand() < 0.35 ? 1 + ((this.rand() * 2) | 0) : 0;
              this.sinceBurst = 0;
            }
            amp = 0;
          }
          if (amp > 0) { this.envD[bank].add(amp, frac); this.envU[bank].add(amp, frac); }
          this.energyTarget = this.pulseAmp * this.combS * (this.cutS > 0.5 ? 0 : 1);
          if (this.thumpAmp > 1e-5) this.envThump.add(this.thumpAmp * cg, frac);
          this.envIntake.add(cg, frac);
          if (this.tickAmp > 0) this.envTick.add(this.tickAmp * cg, frac);
          this.tickAngle = this.theta + 60;
          if (this.popProb > 0 && this.popCountdown < 0 && this.sinceBurst > 0.12 && this.rand() < this.popProb) {
            this.burstLeft = this.rand() < this.spec.overrunBurstProb ? 1 + ((this.rand() * 2) | 0) : 0;
            this.schedulePop(lerp(0.002, 0.015, this.rand()), clamp(crackleScale, 0.2, 2.0));
            this.sinceBurst = 0;
          }
          this.slotIdx = (slot + 1) % this.nCyl;
          this.slotBase += this.slotDeg;
          this.nextFire = this.slotBase + this.imbDeg[this.cylOfSlot[this.slotIdx]] + this.gauss() * this.jitDeg;
        }

        updateMixer(mode, bassBoost) {
          if (mode === this.lastAcousticMode && Math.abs(bassBoost - this.lastBassBoost) < 0.02) return;
          this.lastAcousticMode = mode; this.lastBassBoost = bassBoost;
          const extra = (clamp(bassBoost, 0.4, 1.8) - 1) * 10;
          if (mode === 'track') {
            this.mixLowShelf.setLowShelf(120, 1 + extra, this.sr);
            this.mixHighShelf.setHighShelf(3500, 4, this.sr);
            this.mixLowpass.setLowpass(18000, 0.7, this.sr);
          } else if (mode === 'cabin') {
            this.mixLowShelf.setLowShelf(120, 4 + extra, this.sr);
            this.mixHighShelf.setHighShelf(2500, -6, this.sr);
            this.mixLowpass.setLowpass(1900, 0.6, this.sr);
          } else {
            this.mixLowShelf.setLowShelf(120, 2 + extra, this.sr);
            this.mixHighShelf.setHighShelf(3500, 0, this.sr);
            this.mixLowpass.setLowpass(14000, 0.7, this.sr);
          }
        }

        render(outL, outR, rpmTarget, loadTarget, cutTarget, combTarget, startTarget, twoTarget, mode, gain) {
          const frameCount = outL.length;
          this.updateMixer(mode, 1.0);
          const rpmT = clamp(rpmTarget, 0, 12000), loadT = clamp(loadTarget, 0, 1);
          const cutT = clamp(cutTarget, 0, 1), combT = clamp(combTarget, 0, 1), startT = clamp(startTarget, 0, 1);
          this.twoS = clamp(twoTarget, 0, 1);
          if (!this.initialized) {
            this.rpmS = rpmT; this.loadS = loadT; this.cutS = cutT; this.combS = combT; this.startS = startT;
            this.initialized = true;
          }
          let exGain = 1.0, inGain = 0.85, meGain = 0.80, presetDrive = 1.0, width = 1.0, presetOutGain = 1.0;
          if (mode === 'track') { exGain = 1.25; inGain = 0.85; meGain = 1.0; presetDrive = 1.4; width = 1.2; }
          else if (mode === 'cabin') { exGain = 0.75; inGain = 1.20; meGain = 0.60; presetDrive = 0.9; width = 0.6; presetOutGain = 1.4; }

          const rNorm = clamp(rpmT / this.spec.redlineRpm, 0, 1.1);
          const targetDrive = 1 + 3 * presetDrive * Math.pow(rNorm, 1.5) * (0.4 + 0.6 * loadT);
          this.smoothDrive += (targetDrive - this.smoothDrive) * (1 - Math.exp(-(frameCount / this.sr) / 0.03));
          const driveD = this.smoothDrive, asym = 0.12, tAsym = Math.tanh(asym), normAsym = 1 - tAsym * tAsym;
          const refLevel = 0.3, satRef = (Math.tanh(driveD * refLevel + asym) - tAsym) / normAsym;
          const postDrive = refLevel / Math.max(1e-6, satRef);
          const masterScale = clamp(gain * 1.45, 0, 2.2);

          const eDA = this.envD[0], eDB = this.envD[1], eUA = this.envU[0], eUB = this.envU[1];
          const sr = this.sr, s = this.spec;
          let offset = 0;
          while (offset < frameCount) {
            const subN = Math.min(128, frameCount - offset);
            this.updateBlock(subN, 1.0, 1.0, 1.0);
            for (let n = 0; n < subN; n++) {
              for (let i = 0; i < this.nRamps; i++) this.rampCur[i] += this.rampInc[i];
              this.rpmS += this.aRpm * (rpmT - this.rpmS);
              this.loadS += this.aLoad * (loadT - this.loadS);
              this.cutS += this.aCut * (cutT - this.cutS);
              this.combS += this.aComb * (combT - this.combS);
              this.startS += this.aStart * (startT - this.startS);

              const wobble = this.rampCur[R_WOBBLE];
              const rpmEff = wobble > 1e-9 ? this.rpmS * (1 + wobble * 2 * this.zr * this.zi) : this.rpmS;
              const dTh = rpmEff * 6 / sr;
              this.theta += dTh;
              const a = this.bo * dTh * DEG, a2 = a * a;
              const ca = 1 - a2 * 0.5 + a2 * a2 / 24, sa = a * (1 - a2 / 6);
              const newZr = this.zr * ca - this.zi * sa;
              this.zi = this.zr * sa + this.zi * ca; this.zr = newZr;

              eDA.decay(); eDB.decay(); eUA.decay(); eUB.decay();
              this.envIntake.decay(); this.envThump.decay(); this.envPop.decay(); this.envBlat.decay(); this.envTick.decay();
              if (this.turboCfg) this.envBov.decay();

              if (dTh > 0) {
                if (this.theta >= this.nextFire) this.fire((this.theta - this.nextFire) / dTh, 1.0);
                if (this.theta >= this.tickAngle) {
                  if (this.tickAmp > 0) this.envTick.add(this.tickAmp, (this.theta - this.tickAngle) / dTh);
                  this.tickAngle = 1e9;
                }
              }
              if (this.theta >= 720) {
                this.theta -= 720; this.nextFire -= 720; this.slotBase -= 720;
                if (this.tickAngle < 1e8) this.tickAngle -= 720;
                this.resyncPhasor();
              }
              if (this.popCountdown >= 0) {
                if (this.popCountdown === 0) {
                  this.envPop.set(this.popPendingDecay, this.kPopA);
                  this.envPop.add(this.popPendingAmp, 0);
                  if (this.burstLeft > 0) { this.burstLeft--; this.schedulePop(lerp(0.008, 0.020, this.rand()), 1.0); }
                  else this.popCountdown = -1;
                } else this.popCountdown--;
              }
              this.energy += this.aEnergy * (this.energyTarget - this.energy);
              this.dScale += this.aDScale * (this.rampCur[R_DSCALE] - this.dScale);

              this.powR[0] = 1; this.powI[0] = 0;
              for (let m = 1; m < this.nPow; m++) {
                this.powR[m] = this.powR[m - 1] * this.zr - this.powI[m - 1] * this.zi;
                this.powI[m] = this.powR[m - 1] * this.zi + this.powI[m - 1] * this.zr;
              }
              const white = this.noise(), white2 = this.noise();
              this.turbLp += this.turbC * (white - this.turbLp);
              this.turbLp2 += this.turbC * (white2 - this.turbLp2);
              const nT = this.turbLp * this.turbNorm, nT2 = this.turbLp2 * this.turbNorm;
              const tm = 1 + this.rampCur[R_TURB] * nT;

              let pA = ((1 + this.uRare) * eDA.value() - this.uRare * eUA.value()) * tm;
              let pB = ((1 + this.uRare) * eDB.value() - this.uRare * eUB.value()) * tm;
              const sup = this.energy * (
                this.powR[2] * this.rampCur[R_S3C] - this.powI[2] * this.rampCur[R_S3S] +
                this.powR[4] * this.rampCur[R_S6C] - this.powI[4] * this.rampCur[R_S6S] +
                this.powR[1] * this.rampCur[R_S15C] - this.powI[1] * this.rampCur[R_S15S]
              );
              const thump = this.envThump.value();
              const hollow = this.rampCur[R_HOLLOW];
              const pump = hollow > 1e-9 ? hollow * nT * (0.5 + 0.5 * this.powR[2]) : 0;
              pA = this.dcPulseA.tick(pA + 0.5 * (sup + thump) + pump);
              pB = this.dcPulseB.tick(pB + 0.5 * (sup + thump) + pump);

              const ds = this.dScale;
              const hA = this.hdrA.tick(pA, ds), hB = this.hdrB.tick(pB, ds);
              let x = (pA + pB) * 0.5 + (hA + hB) * 0.5;
              x += this.envPop.value() * (0.2 + 0.8 * nT);
              x += this.envBlat.value() * (0.5 + 0.5 * nT);
              const mp = this.mainPipe.tick(x, ds);
              x = x * 0.5 + mp * 0.5;
              const muff = 0.5 * (this.muf1.tick(x) + this.muf2.tick(x));
              const flap = this.rampCur[R_FLAP];
              x = x * (1 - flap) + muff * flap;
              const tL = this.tailL.tick(x), tR = this.tailR.tick(x);
              const midEx = 0.5 * (tL + tR), sideEx = 0.5 * (tL - tR) + 0.25 * (hA - hB);
              this.raspHpLp += this.raspHpC * (midEx - this.raspHpLp);
              const hp = (midEx - this.raspHpLp) * s.raspDrive;
              const rasp = this.raspLp2.tick(this.raspLp.tick(hp / Math.sqrt(1 + hp * hp)));
              const chE = this.dcEx.tick(this.exLp.tick(midEx) + this.rampCur[R_RASP] * rasp);
              const chES = this.dcExS.tick(this.exLpSide.tick(sideEx));

              const lvlI = this.rampCur[R_INTAKE], envI = this.envIntake.value();
              const srcI = envI * (s.intakeTonal + s.intakeNoise * nT2);
              this.inDirect += this.inDirectC * (srcI - this.inDirect);
              const yI = this.plenum.bp(srcI) + this.runner.bp(srcI) * 0.55 + this.howl.bp(srcI) * s.howlGain + this.inDirect * 0.25;
              let tb = 0, tbS = 0;
              if (this.turboCfg) {
                this.tPhase += this.tInc;
                if (this.tPhase > TWO_PI) this.tPhase -= TWO_PI;
                const tw = this.rampCur[R_TWHINE];
                if (tw > 1e-7) tb += tw * (Math.sin(this.tPhase) + this.turboCfg.whineH2 * Math.sin(2 * this.tPhase));
                const wh = this.rampCur[R_TWHOOSH];
                if (wh > 1e-7) tb += wh * this.whooshBp.bp(white2);
                const eb = this.envBov.value();
                if (eb > 1e-6 || eb < -1e-6) {
                  this.flPhase += this.flInc;
                  if (this.flPhase > TWO_PI) this.flPhase -= TWO_PI;
                  const fd = this.turboCfg.bovFlutter, c = 0.5 + 0.5 * Math.cos(this.flPhase);
                  const b = eb * (1 - fd + fd * c * c) * this.bovBp.bp(white);
                  tb += b; tbS = 0.35 * b;
                }
              }
              const chI = this.dcIn.tick(yI * lvlI + tb);
              const chIS = this.dcInS.tick(this.inSide.bp(envI * nT) * 0.5 * lvlI + tbS);

              let mech = 0;
              if (this.mechTrig) {
                const thRad = this.theta * DEG;
                for (let k = 0; k < this.nOrders; k++) mech += this.rampCur[R_MECH0 + k] * Math.sin(s.mechOrders[k] * thRad);
              } else {
                for (let k = 0; k < this.nOrders; k++) mech += this.rampCur[R_MECH0 + k] * this.powI[this.mechPow[k]];
              }
              mech += this.tickBp2.bp(this.tickBp.bp(this.envTick.value() * white));
              const whine = this.rampCur[R_WHINE];
              if (whine > 1e-6) {
                this.starterPhase += this.whineInc * (rpmEff / Math.max(this.rpmS, 1));
                if (this.starterPhase >= 1) this.starterPhase -= 1;
                const sp = this.starterPhase * TWO_PI;
                mech += whine * (Math.sin(sp) + 0.4 * Math.sin(2 * sp) + 0.1 * white);
              }
              const chM = this.dcMe.tick(mech);

              let fx = 0;
              if (this.barkEnv > 1e-4) {
                this.barkPhase += TWO_PI * 55 / sr;
                this.barkLp += 0.11 * (white - this.barkLp);
                fx += (Math.sin(this.barkPhase) + 0.6 * this.barkLp) * this.barkEnv * 0.44;
                this.barkEnv *= 0.99965;
              }
              if (this.crackEnv > 1e-4) {
                fx += this.crackBp.bp(white) * this.crackEnv * 0.24;
                this.crackEnv *= 0.9982;
              }

              const midBus = (chE * exGain + chI * inGain + chM * meGain) * 0.40;
              const sideBus = (chES * exGain + chIS * inGain) * 0.40;
              let sL = midBus + width * sideBus, sR = midBus - width * sideBus;
              sL = ((Math.tanh(sL * driveD + asym) - tAsym) / normAsym) * postDrive;
              sR = ((Math.tanh(sR * driveD + asym) - tAsym) / normAsym) * postDrive;
              sL = this.mixLowpass.tickL(this.mixHighShelf.tickL(this.mixLowShelf.tickL(this.mixBody.tickL(this.mixHp.tickL(sL))))) * presetOutGain + fx;
              sR = this.mixLowpass.tickR(this.mixHighShelf.tickR(this.mixLowShelf.tickR(this.mixBody.tickR(this.mixHp.tickR(sR))))) * presetOutGain + fx;

              const inst = Math.max(Math.abs(sL), Math.abs(sR));
              this.compEnv += (inst - this.compEnv) * (inst > this.compEnv ? 0.007 : 0.00014);
              const compGain = this.compEnv > 0.16 ? (0.16 + (this.compEnv - 0.16) * 0.25) / this.compEnv : 1;
              outL[offset + n] = ceilingClip(sL * compGain * masterScale);
              outR[offset + n] = ceilingClip(sR * compGain * masterScale);
            }
            for (let i = 0; i < this.nRamps; i++) this.rampCur[i] = this.rampTgt[i];
            offset += subN;
          }
        }
      }

      class EngineSim {
        constructor(sr) {
          this.sr = sr;
          this.wg = new SupercarWaveguideDsp('gt3rs', sr);
          this.mode = 'street';
          this.gear = 'P';
          this.speedKmh = 0;
          this.rawThrottle = 0;
          this.throttleAvailable = false;
          this.cabinOn = true;
          this.avasOn = false;
          this.gain = 0.72;
          // Exact EngineSoundController.kt cabin peak limiter + AVAS 220Hz HPF & exciter!
          this.cabinLimEnv = 0;
          this.limAtk = 1 - Math.exp(-1 / (0.0005 * sr));
          this.limRel = 1 - Math.exp(-1 / (0.055 * sr));
          const rc = 1 / (TWO_PI * 220);
          this.avasHpAlpha = rc / (rc + 1 / sr);
          this.avasHpPrevIn = 0; this.avasHpPrevOut = 0; this.avasPrePrev = 0;
          this.demoRemainingSec = 0;
          this.demoElapsedSec = 0;
          this.effGear = 'P';
          this.effSpeedKmh = 0;
          this.effThrottle = 0;
          this.reset(true);
        }
        setProfile(id, withCrank = true) {
          if (this.wg.profileId !== id) this.wg = new SupercarWaveguideDsp(id, this.sr);
          else this.wg.reset();
          this.reset(withCrank);
        }
        triggerDemo() {
          this.demoElapsedSec = 0;
          this.demoRemainingSec = 9.0;
          this.crankTimerSec = 0;
          this.flareTimerSec = -1;
          this.virtualGear = 1;
          this.shiftCooldownSec = 0;
        }
        stopDemo() { this.demoRemainingSec = 0; }
        sampleDemoCurve(t) {
          if (t < 0.7) return ['P', 0, 0.0];
          if (t < 1.55) return ['P', 0, 0.95];
          if (t < 2.25) return ['P', 0, 0.0];
          if (t < 2.85) return ['P', 0, 0.72];
          if (t < 3.45) return ['P', 0, 0.0];
          if (t < 7.2) {
            const u = clamp((t - 3.45) / 3.75, 0, 1);
            return ['D', 185 * u * (0.65 + 0.35 * u), 0.94];
          }
          const u = clamp((t - 7.2) / 1.8, 0, 1);
          return ['D', 185 * (1 - u), 0.0];
        }
        reset(withCrank = false) {
          this.wg.reset();
          const spec = this.wg.spec;
          if (withCrank) { this.crankTimerSec = spec.crankS; this.flareTimerSec = -1; this.rpm = 230; }
          else { this.crankTimerSec = 0; this.flareTimerSec = -1; this.rpm = spec.idleRpm; }
          this.smoothThrottle = 0; this.shiftThrottle = 0; this.prevSpeedKmh = 0;
          this.smoothSpeedKmh = 0; this.accelMps2 = 0; this.inferredThrottle = 0;
          this.virtualGear = 1; this.shiftCutSec = 0; this.shiftBangAmount = 0; this.shiftCooldownSec = 0;
          this.lastShiftDir = 0; this.lastShiftAgoSec = 10; this.limiterPhase = 0; this.lopePhase = 0;
          this.cabinLimEnv = 0; this.avasHpPrevIn = 0; this.avasHpPrevOut = 0; this.avasPrePrev = 0;
        }
        coupledRpm(speedMps, g, spec) {
          const ratio = spec.gearRatios[clamp(g - 1, 0, spec.gearRatios.length - 1)];
          return (speedMps / spec.tireCircumferenceM) * 60 * ratio * spec.finalDrive;
        }
        step(outL, outR) {
          const dt = outL.length / this.sr;
          const spec = this.wg.spec;
          const demoOn = this.demoRemainingSec > 0;
          let effGear, effSpeedKmh, targetThrottle;

          if (demoOn) {
            const d = this.sampleDemoCurve(this.demoElapsedSec);
            effGear = d[0]; effSpeedKmh = d[1]; targetThrottle = d[2];
            this.demoElapsedSec += dt;
            this.demoRemainingSec = Math.max(0, this.demoRemainingSec - dt);
          } else {
            effGear = this.gear;
            effSpeedKmh = clamp(this.speedKmh, 0, 260);
            if (this.throttleAvailable) {
              targetThrottle = clamp(this.rawThrottle, 0, 1);
            } else {
              // Exact EngineSynthDsp.kt inferredThrottle when dragging speed slider without pedal!
              const accelKmhS = (effSpeedKmh - this.prevSpeedKmh) / Math.max(0.001, dt);
              const targetInf = (effGear === 'P' || effGear === 'N' || effSpeedKmh < 1.0)
                ? 0.0
                : clamp((effSpeedKmh / 140) * 0.45 + clamp(accelKmhS / 14, 0, 0.75), 0, 1);
              this.inferredThrottle += (targetInf - this.inferredThrottle) * (1 - Math.exp(-dt / 0.08));
              targetThrottle = this.inferredThrottle;
            }
            this.prevSpeedKmh = effSpeedKmh;
          }

          this.effGear = effGear;
          this.effSpeedKmh = effSpeedKmh;

          const loadTau = targetThrottle > this.smoothThrottle ? 0.045 : 0.095;
          this.smoothThrottle += (targetThrottle - this.smoothThrottle) * (1 - Math.exp(-dt / loadTau));
          const throttle = this.smoothThrottle;
          this.effThrottle = throttle;

          const aggressive = this.mode === 'track' || demoOn;
          const prevSpd = this.smoothSpeedKmh;
          this.smoothSpeedKmh += (effSpeedKmh - this.smoothSpeedKmh) * (1 - Math.exp(-dt / 0.10));
          const rawAcc = ((this.smoothSpeedKmh - prevSpd) / 3.6) / Math.max(0.001, dt);
          this.accelMps2 += (rawAcc - this.accelMps2) * (1 - Math.exp(-dt / 0.18));
          this.shiftThrottle += (throttle - this.shiftThrottle) * (1 - Math.exp(-dt / 0.25));

          if (this.shiftCutSec > 0) this.shiftCutSec = Math.max(0, this.shiftCutSec - dt);
          if (this.shiftCooldownSec > 0) this.shiftCooldownSec = Math.max(0, this.shiftCooldownSec - dt);
          this.lastShiftAgoSec += dt;

          const inNeutralOrPark = (effGear === 'P' || effGear === 'N') && effSpeedKmh < 1.5;
          let cutOut = 0, combOut = 1, starterOut = 0, twoStepOut = 0, loadOut = throttle;

          if (this.crankTimerSec > 0) {
            this.crankTimerSec = Math.max(0, this.crankTimerSec - dt);
            starterOut = 1; combOut = 0; loadOut = 0;
            this.lopePhase = (this.lopePhase + dt * 11.5) % 1;
            this.rpm = 230 * (1 + 0.12 * Math.sin(TWO_PI * this.lopePhase));
            if (this.crankTimerSec <= 0) { this.flareTimerSec = 0; this.wg.triggerCatchBark(); }
          } else {
            this.lopePhase += dt;
            const idleWobble = spec.idleWobbleRpm * (
              0.55 * Math.sin(TWO_PI * 0.37 * this.lopePhase) +
              0.30 * Math.sin(TWO_PI * 1.13 * this.lopePhase + 1.3)
            );
            let idleTarget = spec.idleRpm + idleWobble;
            if (this.flareTimerSec >= 0) {
              this.flareTimerSec += dt;
              const amp = spec.flareRpm - spec.idleRpm;
              const env = this.flareTimerSec < spec.flareRiseS
                ? Math.sin((this.flareTimerSec / spec.flareRiseS) * (Math.PI * 0.5))
                : Math.exp(-(this.flareTimerSec - spec.flareRiseS) / 0.70);
              idleTarget += amp * env;
              if (this.flareTimerSec > spec.flareRiseS + 4.2) this.flareTimerSec = -1;
            }
            if (inNeutralOrPark) {
              this.virtualGear = 1; this.shiftCooldownSec = 0;
              const target = idleTarget + Math.pow(throttle, 1.3) * (spec.redlineRpm + 350 - idleTarget);
              const rate = target > this.rpm ? spec.freeRevRiseRpmPerS : spec.freeRevFallRpmPerS;
              this.rpm += clamp(target - this.rpm, -rate * dt, rate * dt);
              if (this.rpm >= spec.redlineRpm - 10 && throttle > 0.5) {
                this.limiterPhase = (this.limiterPhase + dt * 11) % 1;
                if (this.limiterPhase < 0.45) { cutOut = 0.90; this.rpm = spec.redlineRpm - 220 * (this.limiterPhase / 0.45); }
                else this.rpm = spec.redlineRpm - 220 * (1 - (this.limiterPhase - 0.45) / 0.55);
              } else this.limiterPhase = 0;
            } else {
              const k = spec.redlineRpm / 9000;
              const upLight = (aggressive ? 4800 : 3100) * k, upFull = spec.redlineRpm - 220, upCurve = aggressive ? 1.0 : 1.35;
              const downLight = (aggressive ? 2500 : 1400) * k, downFull = (aggressive ? 5400 : 4600) * k;
              const brakeDown = (aggressive ? 3900 : 2900) * k, brakeNoUpFloor = (aggressive ? 5600 : 4600) * k, hyst = 850 * k;
              const uShift = clamp((this.shiftThrottle - 0.20) / 0.72, 0, 1);
              const upRpm = upLight + (upFull - upLight) * Math.pow(uShift, upCurve);
              let downRpm = downLight + (downFull - downLight) * Math.pow(clamp(this.shiftThrottle, 0, 1), 2);
              const braking = this.accelMps2 <= -1.6;
              if (braking) downRpm = Math.max(downRpm, brakeDown);

              const maxGear = spec.gearRatios.length, speedMps = this.smoothSpeedKmh / 3.6;
              let g = clamp(this.virtualGear, 1, maxGear);
              const curRpm = this.coupledRpm(speedMps, g, spec);
              const lowRpm = g > 1 ? this.coupledRpm(speedMps, g - 1, spec) : 0;
              const minInt = aggressive ? 0.38 : 0.48;
              const hitRed = curRpm >= spec.redlineRpm * 0.94;
              // Always allow upshift at redline even during fast slider drags; otherwise require shiftThrottle >= 0.08
              const wantUp = g < maxGear && (this.shiftCooldownSec <= 0 || hitRed) &&
                !(this.lastShiftDir === -1 && this.lastShiftAgoSec < 1.2 && !hitRed) &&
                curRpm >= upRpm && (this.shiftThrottle >= 0.08 || hitRed) && (!braking || curRpm >= brakeNoUpFloor || hitRed);
              const hardStop = g > 1 && this.smoothSpeedKmh < 10;
              const decelDn = g > 1 && this.shiftCooldownSec <= 0 &&
                !(this.lastShiftDir === 1 && this.lastShiftAgoSec < 1.2 && !hardStop) &&
                curRpm < downRpm && lowRpm < upRpm - hyst;
              const kickDn = g > 1 && this.shiftCooldownSec <= 0 && this.shiftThrottle >= 0.85 &&
                lowRpm <= 6500 * k && lowRpm < upRpm - hyst * 0.5;

              let didDn = false;
              if (wantUp) {
                g++;
                const cutDur = aggressive ? spec.aggUpshiftCutS : spec.upshiftCutS;
                if (throttle >= (aggressive ? 0.18 : 0.35) || hitRed) {
                  this.shiftCutSec = cutDur;
                  this.shiftBangAmount = aggressive ? spec.aggUpshiftBang : 0.35;
                  if (throttle >= 0.40 || hitRed) this.wg.triggerShiftCrack(Math.max(0.65, throttle));
                }
                this.shiftCooldownSec = minInt; this.lastShiftDir = 1; this.lastShiftAgoSec = 0;
              } else if (hardStop || decelDn || kickDn) {
                g--; didDn = true;
                this.shiftCooldownSec = hardStop ? 0.18 : kickDn ? 0.28 : braking ? 0.32 : minInt;
                this.lastShiftDir = -1; this.lastShiftAgoSec = 0;
              }
              this.virtualGear = g;
              const newRpm = this.coupledRpm(speedMps, g, spec);
              const slipFloor = (g === 1 && speedMps < 5 && throttle > 0.05) ? 1250 + (4800 - 1250) * Math.pow(throttle, 1.4) * k : 0;
              const targetRpm = Math.min(spec.redlineRpm, Math.max(idleTarget, Math.max(newRpm, slipFloor)));
              this.rpm += clamp((targetRpm - this.rpm) * (1 - Math.exp(-dt / 0.04)), -16000 * dt, 16000 * dt);
              if (this.shiftCutSec > 0) {
                cutOut = 0.92; twoStepOut = this.shiftBangAmount;
                this.rpm = Math.max(idleTarget, newRpm + (this.rpm - newRpm) * 0.35);
              } else if (didDn && this.smoothSpeedKmh > 18) {
                this.rpm = Math.min(spec.redlineRpm * 0.94, Math.max(this.rpm, newRpm + (aggressive ? 650 : 260) * k));
                loadOut = Math.max(loadOut, aggressive ? 0.88 : 0.55);
              }
            }
          }

          // Render base unity waveguide stereo PCM
          this.wg.render(outL, outR, this.rpm, loadOut, cutOut, combOut, starterOut, twoStepOut, this.mode, 1.0);

          // Exact EngineSoundController.kt Output Bus Processing:
          // - Cabin: 2.0x (+6 dB) baseline makeup gain + fast dynamic peak limiter + soft-clipper
          // - Exterior AVAS-only: 220 Hz HPF + harmonic exciter (bumper speaker acoustic projection)
          const avasOnly = this.avasOn && !this.cabinOn;
          const effGain = clamp(this.gain, 0.1, 2.0) * (avasOnly ? 1.5 : 2.0);
          const limThresh = 0.88;
          for (let i = 0; i < outL.length; i++) {
            if (avasOnly) {
              const monoIn = (outL[i] + outR[i]) * 0.5;
              const excited = Math.tanh(monoIn * 4.2 + 0.42 * monoIn * Math.abs(monoIn) * 3.8);
              const hp = this.avasHpAlpha * (this.avasHpPrevOut + excited - this.avasHpPrevIn);
              this.avasHpPrevIn = excited; this.avasHpPrevOut = hp;
              const bright = hp + 0.45 * (hp - this.avasPrePrev);
              this.avasPrePrev = hp;
              const driven = bright * 1.65 * effGain;
              const a = Math.abs(driven);
              this.cabinLimEnv += (a - this.cabinLimEnv) * (a > this.cabinLimEnv ? this.limAtk : this.limRel);
              const lg = this.cabinLimEnv > limThresh ? limThresh / this.cabinLimEnv : 1;
              const y = softLimit(driven * lg, 0.84, 0.96);
              outL[i] = y; outR[i] = y;
            } else {
              const rawL = outL[i] * effGain;
              const rawR = outR[i] * effGain;
              const fp = Math.max(Math.abs(rawL), Math.abs(rawR));
              this.cabinLimEnv += (fp - this.cabinLimEnv) * (fp > this.cabinLimEnv ? this.limAtk : this.limRel);
              const lg = this.cabinLimEnv > limThresh ? limThresh / this.cabinLimEnv : 1;
              outL[i] = softLimit(rawL * lg, 0.86, 0.98);
              outR[i] = softLimit(rawR * lg, 0.86, 0.98);
            }
          }
        }
      }
    `;
  }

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

  async function ensureWorkletLoaded(c) {
    if (workletReady) return true;
    if (!c.audioWorklet) return false;
    if (!workletLoading) {
      const code = `
        ${createWaveguideDspSource()}
        class N7WaveguideProcessor extends AudioWorkletProcessor {
          constructor() {
            super();
            this.sim = new EngineSim(sampleRate);
            this.active = false;
            this.reportCounter = 0;
            this.port.onmessage = (e) => {
              const d = e.data;
              if (!d) return;
              if (d.type === 'start') {
                this.active = true;
                this.sim.mode = d.mode || 'street';
                this.sim.setProfile(d.profile || 'gt3rs', !!d.crank);
              } else if (d.type === 'preset') {
                this.sim.setProfile(d.profile || 'gt3rs', !!d.crank);
              } else if (d.type === 'demo') {
                this.active = true;
                this.sim.triggerDemo();
              } else if (d.type === 'stopDemo') {
                this.sim.stopDemo();
              } else if (d.type === 'stop') {
                this.active = false;
                this.sim.stopDemo();
              } else if (d.type === 'telemetry') {
                this.sim.gear = d.gear;
                this.sim.speedKmh = d.speedKmh;
                this.sim.rawThrottle = d.throttle;
                this.sim.throttleAvailable = !!d.throttleAvailable;
                this.sim.cabinOn = !!d.cabinOn;
                this.sim.avasOn = !!d.avasOn;
                this.sim.gain = d.gain;
                if (d.mode) this.sim.mode = d.mode;
              }
            };
          }
          process(inputs, outputs) {
            const out = outputs[0];
            if (!out || !out[0]) return true;
            const outL = out[0], outR = out[1] || out[0];
            if (!this.active) {
              outL.fill(0);
              if (outR !== outL) outR.fill(0);
              return true;
            }
            this.sim.step(outL, outR);
            if (++this.reportCounter >= 8) {
              this.reportCounter = 0;
              this.port.postMessage({
                rpm: this.sim.rpm,
                virtualGear: this.sim.virtualGear,
                gear: this.sim.effGear,
                speedKmh: this.sim.effSpeedKmh,
                throttle: this.sim.effThrottle,
                boost: this.sim.wg.boost,
                crackle: this.sim.wg.isPopActive(),
                bov: this.sim.wg.isBovActive(),
                demoActive: this.sim.demoRemainingSec > 0,
              });
            }
            return true;
          }
        }
        registerProcessor('n7-waveguide-v2', N7WaveguideProcessor);
      `;
      const blobUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
      workletLoading = c.audioWorklet.addModule(blobUrl).then(() => {
        URL.revokeObjectURL(blobUrl);
        workletReady = true;
        return true;
      }).catch(() => {
        URL.revokeObjectURL(blobUrl);
        return false;
      });
    }
    return workletLoading;
  }

  let fallbackSim = null;
  function buildFallbackProcessor(c, profileId, withCrank) {
    if (!fallbackSim) {
      const makeSim = new Function('sr', `${createWaveguideDspSource()}; return new EngineSim(sr);`);
      fallbackSim = makeSim(c.sampleRate);
    }
    fallbackSim.mode = acousticMode;
    fallbackSim.setProfile(profileId, withCrank);
    const proc = c.createScriptProcessor(1024, 0, 2);
    proc.onaudioprocess = (ev) => {
      const outL = ev.outputBuffer.getChannelData(0);
      const outR = ev.outputBuffer.getChannelData(1);
      if (!engineActive) { outL.fill(0); outR.fill(0); return; }
      fallbackSim.step(outL, outR);
      liveState.rpm = fallbackSim.rpm;
      liveState.virtualGear = fallbackSim.virtualGear;
      liveState.gear = fallbackSim.effGear;
      liveState.speedKmh = fallbackSim.effSpeedKmh;
      liveState.throttle = fallbackSim.effThrottle;
      liveState.boost = fallbackSim.wg.boost;
      liveState.crackle = fallbackSim.wg.isPopActive();
      liveState.bov = fallbackSim.wg.isBovActive();
      liveState.demoActive = fallbackSim.demoRemainingSec > 0;
      liveState.active = true;
    };
    return proc;
  }

  function startEngine(presetIdx, withCrank = true, onReady = null) {
    const c = ensureCtx();
    if (!c) return;
    currentPreset = ((presetIdx % SUPERCAR_PRESETS.length) + SUPERCAR_PRESETS.length) % SUPERCAR_PRESETS.length;
    const profileId = SUPERCAR_PRESETS[currentPreset].id;
    engineActive = true;
    liveState.active = true;

    if (!engineGain) {
      engineGain = c.createGain();
      engineGain.gain.value = 0.0001;
      engineGain.connect(c.destination);
    }

    if (engineNode && engineNode.port) {
      engineNode.port.postMessage({ type: 'start', profile: profileId, mode: acousticMode, crank: withCrank });
      engineGain.gain.setTargetAtTime(0.85, c.currentTime, 0.03);
      if (onReady) onReady();
      return;
    }

    ensureWorkletLoaded(c).then((ok) => {
      if (!engineActive) return;
      if (!engineNode) {
        if (ok) {
          const node = new AudioWorkletNode(c, 'n7-waveguide-v2', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
          node.port.onmessage = (e) => {
            const d = e.data;
            if (!d) return;
            liveState.rpm = d.rpm;
            liveState.virtualGear = d.virtualGear;
            liveState.gear = d.gear;
            liveState.speedKmh = d.speedKmh;
            liveState.throttle = d.throttle;
            liveState.boost = d.boost;
            liveState.crackle = d.crackle;
            liveState.bov = d.bov;
            liveState.demoActive = d.demoActive;
            liveState.active = engineActive;
          };
          node.connect(engineGain);
          engineNode = node;
        } else {
          const node = buildFallbackProcessor(c, profileId, withCrank);
          node.connect(engineGain);
          engineNode = node;
        }
      }
      if (engineNode.port) {
        engineNode.port.postMessage({ type: 'start', profile: profileId, mode: acousticMode, crank: withCrank });
      } else if (fallbackSim) {
        fallbackSim.mode = acousticMode;
        fallbackSim.setProfile(profileId, withCrank);
      }
      engineGain.gain.setTargetAtTime(0.85, c.currentTime, 0.03);
      if (onReady) onReady();
    });
  }

  function stopEngine() {
    engineActive = false;
    liveState.active = false;
    liveState.demoActive = false;
    if (engineGain && ctx) {
      try { engineGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04); } catch (_) {}
    }
    if (engineNode && engineNode.port) {
      try { engineNode.port.postMessage({ type: 'stop' }); } catch (_) {}
    } else if (fallbackSim) {
      fallbackSim.stopDemo();
    }
  }

  function triggerDemo() {
    if (!engineActive) {
      startEngine(currentPreset, false, () => {
        if (engineNode && engineNode.port) engineNode.port.postMessage({ type: 'demo' });
        else if (fallbackSim) fallbackSim.triggerDemo();
      });
    } else if (engineNode && engineNode.port) {
      engineNode.port.postMessage({ type: 'demo' });
    } else if (fallbackSim) {
      fallbackSim.triggerDemo();
    }
  }

  function updateEngine(gear, speedKmh, throttle, throttleAvailable, cabinOn, avasOn, volumePct, modeOverride = null) {
    const anyOn = cabinOn || avasOn;
    if (!anyOn) {
      if (engineActive) stopEngine();
      return;
    }
    if (!engineActive) startEngine(currentPreset, true);
    const mode = modeOverride || acousticMode;
    const gain = Math.min(1.15, Math.max(0.28, (volumePct / 100) * 1.05));
    if (engineNode && engineNode.port) {
      engineNode.port.postMessage({
        type: 'telemetry',
        gear,
        speedKmh,
        throttle,
        throttleAvailable,
        cabinOn,
        avasOn,
        gain,
        mode,
      });
    } else if (fallbackSim) {
      fallbackSim.gear = gear;
      fallbackSim.speedKmh = speedKmh;
      fallbackSim.rawThrottle = throttle;
      fallbackSim.throttleAvailable = !!throttleAvailable;
      fallbackSim.cabinOn = !!cabinOn;
      fallbackSim.avasOn = !!avasOn;
      fallbackSim.gain = gain;
      fallbackSim.mode = mode;
    }
  }

  function setPreset(idx, cabinOn, avasOn) {
    currentPreset = ((idx % SUPERCAR_PRESETS.length) + SUPERCAR_PRESETS.length) % SUPERCAR_PRESETS.length;
    const profileId = SUPERCAR_PRESETS[currentPreset].id;
    if (cabinOn || avasOn) {
      if (engineNode && engineNode.port) {
        engineNode.port.postMessage({ type: 'preset', profile: profileId, crank: true });
      } else {
        startEngine(currentPreset, true);
      }
    }
    return SUPERCAR_PRESETS[currentPreset];
  }

  function setAcousticMode(mode) {
    acousticMode = mode;
  }

  function getAcousticMode() {
    return acousticMode;
  }

  function getEngineLiveState() {
    return liveState;
  }

  // ==================== CHIMES, READY SOUNDS & AVAS SPEECH ====================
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
      playTone([midiHz(74)], 0.75, 0.14, 'sine', 0);
      setTimeout(() => playTone([midiHz(81), midiHz(62)], 1.0, 0.13, 'triangle', 0), 210);
    } else if (mode === 'R3') {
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
  function playAegisBeep() { playTone([1568, 1568], 0.09, 0.09, 'sine', 0.12); }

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
    setAcousticMode,
    getAcousticMode,
    triggerDemo,
    getEngineLiveState,
    playLockSound,
    playTurnClick,
    playWelcome,
    playReadyChime,
    playReadySound,
    playAegisBeep,
    speakAvas,
  };
})();
