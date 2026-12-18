"use strict";
/* ============================================================================
   ALPHACR v2.5 — Unified Hybrid AlphaZero-Cricket Engine (IPL + T20I Master)
   ----------------------------------------------------------------------------
   Architecture:
     1. Multi-Head Neural Network (IN_DIM = 42, backward-compat with v2):
          - V(s)   : Value Head -> P(batting team wins)
          - PB(s)  : Batting Intent Policy -> [def, neu, agg, hard]
          - PBZ(s) : Batting Target-Zone Policy -> [off, straight, leg]
          - PW(s)  : Bowling Delivery Policy -> 9 pace/spin deliveries
          - PWL(s) : Bowling Line Policy -> [off, st, leg]
          - PF(s)  : Fielding Macro Policy -> [att, bal, def, death]
          - PFZ(s) : Fielding 6-Zone Priority -> [cover, straight, leg, point, fine, third]
     2. Side-effect-free Expectimax + 2-Ball Lookahead Search (hard & legend)
        using live match physics (zero mutation of live match/innings objects).
     3. Per-Match Live Bayesian Opponent Habit Model (WeakMap keyed by match
        so serialized match state is never polluted).
     4. Real-Life IPL & International T20 Tactical Engine (`t20TeacherTargets`):
        - Situational Batting (Powerplay ring attack, Middle-overs strike
          rotation & targeting weaker bowlers, Set-batter acceleration,
          Death finishing, Chase cruise/surge/launch, Short-format discipline,
          Gap-finding & line-legal shot selection).
        - True "Bowl-to-Your-Field" Synergy (aligning line & length to live
          field openness `offOpen`/`legOpen`/`strOpen` and macro ring `inn.fld`,
          batter weakness traps, new-batter pressure, pitch/dew plans, variety).
        - Proactive IPL/T20I Fielding (phase-aware macro fields + 6-zone trap
          geometry for PP seam, wide-off rings, bouncer traps, death power
          rings, spin turning-away traps, and LHB/RHB adjustments).
        - IPL/T20I Captaincy (Bowler phase rotation & death-quota preservation,
          Batting order finisher/spin-hitter/anchor/left-right matchups).
   ============================================================================ */

const INTENTS = ["def", "neu", "agg", "hard"];
const BAT_ZONES = ["off", "straight", "leg"];
const ALL_DELS = ["good", "bounce", "york", "slow", "wide", "stock", "flight", "arm", "googly"];
const BOWL_LINES = ["off", "st", "leg"];
const FIELDS = ["att", "bal", "def", "death"];
const FLD_ZONES = ["cover", "straight", "leg", "point", "fine", "third"];

const DEL_IDX = Object.fromEntries(ALL_DELS.map((d, i) => [d, i]));
const INT_IDX = Object.fromEntries(INTENTS.map((k, i) => [k, i]));
const LINE_IDX = Object.fromEntries(BOWL_LINES.map((k, i) => [k, i]));
const FLD_IDX = Object.fromEntries(FIELDS.map((k, i) => [k, i]));
const FZONE_IDX = Object.fromEntries(FLD_ZONES.map((k, i) => [k, i]));
const BZONE_IDX = Object.fromEntries(BAT_ZONES.map((k, i) => [k, i]));

const IN_DIM = 42;
const VH1 = 48, VH2 = 24;
const PH1 = 32, SH1 = 24;

const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const DIFF_CFG = {
  easy:   { temp: 0.055, lookahead: false, oppAdapt: false },
  normal: { temp: 0.024, lookahead: false, oppAdapt: true  },
  hard:   { temp: 0.011, lookahead: true,  oppAdapt: true  },
  legend: { temp: 0.004, lookahead: true,  oppAdapt: true  }
};
function diffCfg(m) { return DIFF_CFG[(m && m.lvl) || "normal"] || DIFF_CFG.normal; }

const sigmoid = x => x >= 0 ? 1 / (1 + Math.exp(-x)) : (Math.exp(x) / (1 + Math.exp(x)));

function softmax(arr) {
  let mx = -1e9;
  for (let i = 0; i < arr.length; i++) if (arr[i] > mx) mx = arr[i];
  const ex = new Float64Array(arr.length);
  let s = 0;
  for (let i = 0; i < arr.length; i++) { ex[i] = Math.exp(clamp(arr[i] - mx, -30, 30)); s += ex[i]; }
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = ex[i] / (s || 1);
  return out;
}

function normProbs(arr) {
  let s = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = Math.max(0.001, arr[i] || 0);
    arr[i] = v;
    s += v;
  }
  for (let i = 0; i < arr.length; i++) arr[i] /= (s || 1);
  return arr;
}

/* ---------- Neural Network Initialization & Forward Pass ---------- */
function randMat(rows, cols, scale, rng) {
  const m = new Array(rows);
  for (let r = 0; r < rows; r++) {
    const row = new Array(cols);
    for (let c = 0; c < cols; c++) row[c] = +(((rng() * 2 - 1) * scale).toFixed(5));
    m[r] = row;
  }
  return m;
}
function zeroVec(n) { return new Array(n).fill(0); }
function mkPolicyHead(inD, hid, outD, rng) {
  return {
    W1: randMat(hid, inD, Math.sqrt(2 / (inD + hid)), rng),
    b1: zeroVec(hid),
    W2: randMat(outD, hid, Math.sqrt(2 / (hid + outD)), rng),
    b2: zeroVec(outD)
  };
}

function createEmptyWeights(seed = 42) {
  let s = seed >>> 0;
  const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  return {
    ver: 2,
    gen: 0,
    games: 0,
    inDim: IN_DIM,
    V: {
      W1: randMat(VH1, IN_DIM, Math.sqrt(2 / (IN_DIM + VH1)), rng),
      b1: zeroVec(VH1),
      W2: randMat(VH2, VH1, Math.sqrt(2 / (VH1 + VH2)), rng),
      b2: zeroVec(VH2),
      W3: randMat(1, VH2, Math.sqrt(2 / (VH2 + 1)), rng)[0],
      b3: 0
    },
    PB: mkPolicyHead(IN_DIM, PH1, INTENTS.length, rng),
    PBZ: mkPolicyHead(IN_DIM, SH1, BAT_ZONES.length, rng),
    PW: mkPolicyHead(IN_DIM, PH1, ALL_DELS.length, rng),
    PWL: mkPolicyHead(IN_DIM, SH1, BOWL_LINES.length, rng),
    PF: mkPolicyHead(IN_DIM, SH1, FIELDS.length, rng),
    PFZ: mkPolicyHead(IN_DIM, SH1, FLD_ZONES.length, rng)
  };
}

function forwardValue(x, W) {
  const V = W && W.V;
  if (!V || !V.W1 || !V.W1.length) return 0.5;
  const h1 = new Float64Array(V.b1.length);
  const d = Math.min(x.length, V.W1[0].length);
  for (let i = 0; i < V.b1.length; i++) {
    let a = V.b1[i];
    const row = V.W1[i];
    for (let j = 0; j < d; j++) a += row[j] * x[j];
    h1[i] = Math.tanh(a);
  }
  const h2 = new Float64Array(V.b2.length);
  for (let i = 0; i < V.b2.length; i++) {
    let a = V.b2[i];
    const row = V.W2[i];
    for (let j = 0; j < h1.length; j++) a += row[j] * h1[j];
    h2[i] = Math.tanh(a);
  }
  let z = V.b3;
  for (let i = 0; i < h2.length; i++) z += V.W3[i] * h2[i];
  return sigmoid(z);
}

function forwardPolicy(x, head) {
  if (!head || !head.W1 || !head.W1.length) return null;
  const h1 = new Float64Array(head.b1.length);
  const d = Math.min(x.length, head.W1[0].length);
  for (let i = 0; i < head.b1.length; i++) {
    let a = head.b1[i];
    const row = head.W1[i];
    for (let j = 0; j < d; j++) a += row[j] * x[j];
    h1[i] = Math.tanh(a);
  }
  const logits = new Array(head.b2.length);
  for (let i = 0; i < head.b2.length; i++) {
    let a = head.b2[i];
    const row = head.W2[i];
    for (let j = 0; j < h1.length; j++) a += row[j] * h1[j];
    logits[i] = a;
  }
  return softmax(logits);
}

/* ---------- Continuous State Encoder (42 features, backward-compat with 34) ---------- */
function bowlTankMetrics(api, m, inn, extraUsedId) {
  const q = api.quota(m);
  const N = api.TB(m, inn) / 6;
  const o = Math.floor(inn.B / 6);
  const oversLeft = Math.max(1, N - o);
  const dStart = Math.ceil(N * 0.8);
  const deathLeft = Math.max(0, N - Math.max(dStart, o));

  const frontScores = [];
  const deathScores = [];
  const bx = inn.bx || [];
  for (let k = 0; k < bx.length; k++) {
    const id = bx[k];
    const used = (inn.bw && inn.bw[id] ? Math.floor(inn.bw[id].b / 6) : 0) + (id === extraUsedId ? 1 : 0);
    const rem = Math.max(0, q - used);
    if (rem <= 0) continue;
    const sk = api.bowlSkill(id);
    const ph = api.bowlPhase ? api.bowlPhase(id) : "MID";
    const sub = api.getSubStats ? api.getSubStats(id) : null;
    const clu = sub && sub.bowl ? sub.bowl.clu : sk;
    const dScore = sk * 0.72 + clu * 0.28 + (ph === "DEATH" ? 4.5 : ph === "MID" ? 0 : -2.5);
    for (let r = 0; r < rem; r++) {
      frontScores.push(sk);
      deathScores.push(dScore);
    }
  }
  frontScores.sort((a, b) => b - a);
  deathScores.sort((a, b) => b - a);

  const takeF = Math.min(oversLeft, frontScores.length);
  let avgF = 60;
  if (takeF > 0) {
    let s = 0;
    for (let i = 0; i < takeF; i++) s += frontScores[i];
    avgF = s / takeF;
  }
  const takeD = Math.min(Math.max(1, deathLeft), deathScores.length);
  let avgD = 60;
  if (takeD > 0) {
    let s = 0;
    for (let i = 0; i < takeD; i++) s += deathScores[i];
    avgD = s / takeD;
  }
  return {
    frontNorm: clamp((avgF - 75) / 20, -1.5, 1.5),
    deathNorm: clamp((avgD - 75) / 20, -1.5, 1.5)
  };
}

function nextBatMetric(api, inn, extraWkts) {
  const xi = inn.xi || [];
  const nextIdx = Math.min(xi.length - 1, (inn.nxt != null ? inn.nxt : 2) + (extraWkts || 0));
  if (nextIdx >= xi.length) return -1.5;
  let s = 0, c = 0;
  for (let k = nextIdx; k < Math.min(xi.length, nextIdx + 3); k++) {
    s += api.batSkill(xi[k]);
    c++;
  }
  return c ? clamp((s / c - 72) / 20, -1.5, 1.5) : -1.5;
}

function encodeState(api, m, inn, ov) {
  const o = ov || {};
  const totalBalls = Math.max(6, api.TB(m, inn));
  const B = o.B != null ? o.B : inn.B;
  const R = o.R != null ? o.R : inn.R;
  const W = o.W != null ? o.W : inn.W;
  const maxW = Math.max(1, (inn.xi ? inn.xi.length : 11) - 1);
  const ballsLeft = Math.max(0, totalBalls - B);
  const wktsLeft = Math.max(0, maxW - W);
  const isChase = api.chase(m) ? 1 : 0;
  const tgt = isChase ? (m.tgt || 0) : 0;
  const runsNeeded = isChase ? Math.max(0, tgt - R) : 0;

  const pp = !inn.so && B < totalBalls * 0.3 ? 1 : 0;
  const dth = (inn.so || B >= totalBalls * 0.8) ? 1 : 0;
  const curRR = B > 0 ? (R / B) * 6 : 8.0;
  const rrr = isChase && ballsLeft > 0 ? (runsNeeded / ballsLeft) * 6 : 0;

  const bat = o.bat != null ? o.bat : inn.st;
  const bowl = o.bowl != null ? o.bowl : inn.bow;

  const effBat = bat != null ? api.effBatRating(m, inn, bat) : 72;
  const effBowl = bowl != null ? api.effBowlRating(m, inn, bowl) : 72;
  const bSub = (bat != null && api.getSubStats) ? api.getSubStats(bat).bat : { tim: effBat, pow: effBat, spn: effBat, fin: effBat };
  const wSub = (bowl != null && api.getSubStats) ? api.getSubStats(bowl).bowl : { mov: effBowl, ctl: effBowl, var: effBowl, clu: effBowl };
  const sp = bowl != null && api.isSpin(bowl) ? 1 : 0;

  const stRec = bat != null && inn.bt && inn.bt[bat] ? inn.bt[bat] : { r: 0, b: 0 };
  const bFaced = o.bFaced != null ? o.bFaced : (stRec.b || 0);
  const bSR = bFaced >= 3 ? (stRec.r / bFaced) * 100 : 125;

  const curPh = dth ? "DEATH" : pp ? "PP" : "MID";
  const bPh = (bowl != null && api.bowlPhase) ? api.bowlPhase(bowl) : "MID";
  const phFit = bPh === curPh ? 1 : (curPh === "MID" ? 0 : -0.5);

  const pt = m.pitch || "bal";
  const dewAct = (m.dew && (m.cur % 2 === 1)) ? 1 : 0;
  const dots = o.dots != null ? o.dots : (inn.dots || 0);

  const q = Math.max(1, api.quota(m));
  const bowlUsed = (bowl != null && inn.bw && inn.bw[bowl]) ? Math.floor(inn.bw[bowl].b / 6) : 0;
  const bowlRem = Math.max(0, q - bowlUsed - (o.extraUsedId === bowl ? 1 : 0));

  const tank = o.tank || bowlTankMetrics(api, m, inn, o.extraUsedId);
  const nextBat = o.nextBat != null ? o.nextBat : nextBatMetric(api, inn, o.extraWkts || 0);

  const isLHB = (bat != null && api.isLHB) ? (api.isLHB(bat) ? 1 : 0) : 0;
  const tr = (bat != null && api.traits) ? api.traits(bat) : ["", ""];
  const ts = tr[0] || "", tw = tr[1] || "";
  const batWeakMatch = sp
    ? (tw === "spinW" ? 1 : 0)
    : ((tw === "paceW" || tw === "shortW" || tw === "yorkW" || tw === "slowW" || tw === "wideW") ? 1 : 0);
  const batStrMatch = sp
    ? ((ts === "spin" || ts === "pow") ? 1 : 0)
    : ((ts === "pace" || ts === "short" || ts === "york" || ts === "wide" || ts === "pow") ? 1 : 0);
  const nsId = inn.ns;
  const effNS = nsId != null ? api.effBatRating(m, inn, nsId) : 68;
  const overBallsLeft = (6 - (B % 6)) / 6;
  const fOpen = (api.fieldOpenness && inn) ? api.fieldOpenness(inn, o.fldOverride) : [0, 0, 0];

  return [
    ballsLeft / totalBalls,                                                // 0: balls left frac
    Math.min(1, ballsLeft / 120),                                          // 1: format scale
    wktsLeft / 10,                                                         // 2: wickets left frac
    isChase,                                                               // 3: is 2nd innings
    isChase ? clamp((rrr - 8.5) / 8, -1.5, 2.0) : 0,                       // 4: RRR pressure
    isChase ? clamp(runsNeeded / Math.max(1, tgt), 0, 1.5)
            : clamp(R / Math.max(1, totalBalls * 1.45), 0, 1.5),           // 5: score progress
    clamp((curRR - 8.2) / 6, -1.5, 1.5),                                   // 6: current RR vs par
    pp,                                                                    // 7: powerplay
    dth,                                                                   // 8: death
    clamp((effBat - 75) / 20, -2, 1.5),                                    // 9: eff bat rating
    clamp((bSub.tim - 75) / 25, -2, 1.5),                                  // 10: TIM
    clamp((bSub.pow - 75) / 25, -2, 1.5),                                  // 11: POW
    clamp((bSub.spn - 75) / 25, -2, 1.5),                                  // 12: SPN
    clamp((bSub.fin - 75) / 25, -2, 1.5),                                  // 13: FIN
    Math.min(1, bFaced / 20),                                              // 14: batter set-ness
    clamp((bSR - 125) / 80, -1, 1),                                        // 15: batter momentum
    clamp((effBowl - 75) / 20, -2, 1.5),                                   // 16: eff bowl rating
    sp,                                                                    // 17: is spin
    clamp((wSub.mov - 75) / 25, -2, 1.5),                                  // 18: MOV
    clamp((wSub.ctl - 75) / 25, -2, 1.5),                                  // 19: CTL
    clamp(((wSub.var != null ? wSub.var : effBowl) - 75) / 25, -2, 1.5),   // 20: VAR
    clamp((wSub.clu - 75) / 25, -2, 1.5),                                  // 21: CLU
    phFit,                                                                 // 22: bowler phase fit
    pt === "flat" ? 1 : 0,                                                 // 23: flat
    pt === "green" ? 1 : 0,                                                // 24: green
    pt === "dry" ? 1 : 0,                                                  // 25: dry
    pt === "red" ? 1 : 0,                                                  // 26: red
    pt === "slow" ? 1 : 0,                                                 // 27: slow
    dewAct,                                                                // 28: dew
    Math.min(1, dots / 4),                                                 // 29: consec dots
    Math.min(1, bowlRem / q),                                              // 30: bowler overs left
    tank.frontNorm,                                                        // 31: remaining frontline tank
    tank.deathNorm,                                                        // 32: remaining death tank
    nextBat,                                                               // 33: remaining batting depth
    isLHB,                                                                 // 34: left-hand batter
    batWeakMatch,                                                          // 35: batter weakness vs bowler type
    batStrMatch,                                                           // 36: batter strength vs bowler type
    clamp((effNS - 75) / 20, -2, 1.5),                                     // 37: non-striker rating
    overBallsLeft,                                                         // 38: balls left in over frac
    clamp(fOpen[0] || 0, -1, 1),                                           // 39: off-side field openness
    clamp(fOpen[1] || 0, -1, 1),                                           // 40: leg-side field openness
    clamp(fOpen[2] || 0, -1, 1)                                            // 41: straight/behind openness
  ].map(v => Number.isFinite(v) ? v : 0);
}

/* ============================================================================
   REAL IPL & INTERNATIONAL T20 CRICKET TEACHER (A-to-Z Tactical Blueprint)
   ----------------------------------------------------------------------------
   Computes real-cricket tactical priors for all 6 policy heads:
     - batIntent [def, neu, agg, hard]
     - batZone   [off, straight, leg]
     - bowlDel   [good, bounce, york, slow, wide, stock, flight, arm, googly]
     - bowlLine  [off, st, leg]
     - fldMacro  [att, bal, def, death]
     - fldZones  [cover, straight, leg, point, fine, third]
   Used both for:
     (a) Supervised Teacher Pre-Training of all 7 neural heads, and
     (b) Subtle, physics-consistent tactical calibration during live Expectimax.
   ============================================================================ */
function t20TeacherTargets(api, m, inn, ov) {
  const o = ov || {};
  const totalBalls = Math.max(6, api.TB(m, inn));
  const B = inn.B || 0, R = inn.R || 0, W = inn.W || 0;
  const maxW = Math.max(1, (inn.xi ? inn.xi.length : 11) - 1);
  const ballsLeft = Math.max(1, totalBalls - B);
  const wktsLeft = Math.max(0, maxW - W);
  const isChase = !!api.chase(m);
  const tgt = isChase ? (m.tgt || 0) : 0;
  const runsNeeded = isChase ? Math.max(0, tgt - R) : 0;
  const rrr = isChase ? (runsNeeded / ballsLeft) * 6 : 0;
  const curRR = B > 0 ? (R / B) * 6 : 8.5;
  const shortFmt = totalBalls <= 60;
  const pp = !inn.so && B < totalBalls * 0.3;
  const dth = !!(inn.so || B >= totalBalls * 0.8);
  const mid = !pp && !dth;
  const pt = (m && m.pitch) || "bal";
  const dewAct = !!(m && m.dew && (m.cur % 2 === 1));

  const bat = o.bat != null ? o.bat : inn.st;
  const bowl = o.bowl != null ? o.bowl : inn.bow;
  const effBat = bat != null ? api.effBatRating(m, inn, bat) : 74;
  const effBowl = bowl != null ? api.effBowlRating(m, inn, bowl) : 76;
  const bSub = (bat != null && api.getSubStats) ? api.getSubStats(bat).bat : { tim: effBat, pow: effBat, spn: effBat, fin: effBat };
  const wSub = (bowl != null && api.getSubStats) ? api.getSubStats(bowl).bowl : { mov: effBowl, ctl: effBowl, var: effBowl, clu: effBowl };
  const sp = bowl != null && api.isSpin(bowl);
  const stRec = (bat != null && inn.bt && inn.bt[bat]) ? inn.bt[bat] : { r: 0, b: 0 };
  const bFaced = stRec.b || 0;
  const bSR = bFaced >= 3 ? (stRec.r / bFaced) * 100 : 125;
  const isSet = bFaced >= 8 || stRec.r >= 20;
  const isFresh = bFaced < 3;
  const isLHB = (bat != null && api.isLHB) ? !!api.isLHB(bat) : false;
  const tr = (bat != null && api.traits) ? api.traits(bat) : ["", ""];
  const ts = tr[0] || "", tw = tr[1] || "";
  const fOpen = (api.fieldOpenness && inn) ? api.fieldOpenness(inn, o.fldOverride) : [0, 0, 0];
  const offOpen = fOpen[0] || 0, legOpen = fOpen[1] || 0, strOpen = fOpen[2] || 0;
  const fld = o.fldOverride || (inn && inn.fld) || "bal";
  const dots = inn.dots || 0;

  /* ---- 1. SITUATIONAL IPL / T20I BATTING INTENT [def, neu, agg, hard] ---- */
  let bi = [0.04, 0.30, 0.44, 0.22];
  const collapse = (wktsLeft <= 4 && ballsLeft >= 18) || (pp && W >= 3);
  const weakBowler = effBowl <= 79 || (api.isFrontlineBowler && bowl != null && !api.isFrontlineBowler(bowl));
  const eliteBowler = effBowl >= 86;
  const tailender = effBat < 65;

  if (pp) {
    // Powerplay: exploit 2-outside ring aggressively unless top-order collapsed
    bi = collapse ? [0.10, 0.48, 0.34, 0.08] : [0.02, 0.20, 0.48, 0.30];
    if (pt === "green" && isFresh && eliteBowler) bi = [0.08, 0.48, 0.34, 0.10];
    if (pt === "flat" || dewAct) { bi[2] += 0.08; bi[3] += 0.10; bi[1] -= 0.12; }
  } else if (mid) {
    // Middle overs: strike rotation + target weak bowlers + accelerate once set
    bi = [0.05, 0.38, 0.41, 0.16];
    if (isSet) { bi[2] += 0.12; bi[3] += 0.14; bi[1] -= 0.18; }
    if (weakBowler) { bi[2] += 0.12; bi[3] += 0.14; bi[1] -= 0.16; }
    if (eliteBowler && isFresh) { bi[1] += 0.18; bi[2] -= 0.08; bi[3] -= 0.08; }
    if (sp && bSub.spn >= 84) { bi[2] += 0.10; bi[3] += 0.08; bi[1] -= 0.12; }
    if (sp && tw === "spinW" && isFresh) { bi[1] += 0.16; bi[3] -= 0.10; }
    if (collapse) { bi = [0.14, 0.54, 0.26, 0.06]; }
  } else {
    // Death overs: IPL/T20I finishing tempo
    bi = [0.01, 0.12, 0.38, 0.49];
    if (bSub.fin >= 82 || bSub.pow >= 82 || isSet) { bi[3] += 0.14; bi[1] -= 0.06; }
    if (wktsLeft <= 2 && ballsLeft > 6 && (!isChase || rrr < 9.5)) { bi = [0.04, 0.30, 0.44, 0.22]; }
  }

  // Chase intelligence overrides (cruise / controlled surge / full launch)
  if (isChase) {
    if (runsNeeded <= ballsLeft * 0.9 && rrr <= 6.8 && wktsLeft >= 3) {
      // Cruise control — don't throw away wickets!
      bi = [0.05, 0.56, 0.33, 0.06];
    } else if (rrr >= 11.5 || (ballsLeft <= 6 && runsNeeded > ballsLeft)) {
      // Must launch
      bi = [0.005, 0.06, 0.28, 0.655];
    } else if (rrr >= 9.2) {
      bi[2] += 0.10; bi[3] += 0.14; bi[1] -= 0.16; bi[0] *= 0.25;
    }
  } else if (B >= totalBalls * 0.45 && curRR < 7.5 && wktsLeft >= 5) {
    // 1st innings behind par with wickets in hand -> shift gears up
    bi[2] += 0.10; bi[3] += 0.12; bi[1] -= 0.14;
  }

  // Consecutive dot-ball pressure (rotate or release)
  if (dots >= 2 && !collapse) { bi[2] += 0.08; bi[1] += 0.04; bi[0] *= 0.3; }
  // Tailender discipline: rotate strike or swing in death, don't gift wicket in middle
  if (tailender && !dth && (!isChase || rrr < 10)) { bi[1] += 0.20; bi[3] -= 0.12; }
  // Short-format (5/10 ov) guard: almost never passive 'def' unless deep collapse
  if (shortFmt && !(W >= 5 && ballsLeft >= 12 && (!isChase || rrr < 8.5))) {
    bi[1] += bi[0] * 0.7;
    bi[2] += bi[0] * 0.3;
    bi[0] = 0.005;
  }
  if (ballsLeft <= 6) { bi[0] = 0.002; bi[3] += 0.15; }
  const batIntent = normProbs(bi);

  /* ---- 2. BATTING TARGET ZONE [off, straight, leg] ---- */
  const bz = [
    0.34 + offOpen * 0.32 + (pp ? 0.08 : 0) + (isLHB ? 0.04 : 0),
    0.30 + strOpen * 0.30 + (dth ? 0.06 : 0) + (sp ? 0.04 : 0),
    0.36 + legOpen * 0.32 + (bSub.pow >= 82 ? 0.05 : 0) - (pt === "green" && pp ? 0.06 : 0)
  ];
  const batZone = normProbs(bz);

  /* ---- 3. FIELDING MACRO [att, bal, def, death] ---- */
  const fa = api.fieldsAllowed ? api.fieldsAllowed(m, inn) : FIELDS;
  let fm = [0.22, 0.38, 0.26, 0.14];
  if (pp) {
    if (isFresh || pt === "green" || pt === "dry" || dots >= 2 || W >= 2) fm = [0.58, 0.38, 0.02, 0.02];
    else if (isSet || bSR >= 145 || pt === "flat") fm = [0.24, 0.72, 0.02, 0.02];
    else fm = [0.44, 0.52, 0.02, 0.02];
  } else if (mid) {
    if ((isFresh || tailender) && (W >= 2 || dots >= 1) && (!isChase || rrr >= 7.5)) {
      fm = [0.46, 0.36, 0.16, 0.02];
    } else if (isSet || effBat >= 84 || pt === "flat" || dewAct) {
      fm = [0.05, 0.30, 0.58, 0.07];
    } else {
      fm = [0.16, 0.44, 0.36, 0.04];
    }
  } else {
    // Death overs
    if (wktsLeft <= 1 && isChase && runsNeeded >= 18) fm = [0.25, 0.30, 0.25, 0.20];
    else if (sp || tailender) fm = [0.04, 0.14, 0.42, 0.40];
    else fm = [0.02, 0.08, 0.26, 0.64];
  }
  // Mask illegal fields
  for (let i = 0; i < FIELDS.length; i++) {
    if (!fa.includes(FIELDS[i])) fm[i] = 0.001;
  }
  const fldMacro = normProbs(fm);

  /* ---- 4. PROACTIVE 6-ZONE FIELD GEOMETRY [cover, straight, leg, point, fine, third] ---- */
  // Indices: 0:cover, 1:straight, 2:leg, 3:point, 4:fine, 5:third
  let fz = [0.18, 0.18, 0.18, 0.16, 0.15, 0.15];
  if (pp) {
    // Powerplay: catching ring + off-side drive/cut protection
    fz = (pt === "green" || isFresh)
      ? [0.22, 0.14, 0.14, 0.22, 0.10, 0.18]
      : [0.22, 0.17, 0.18, 0.18, 0.11, 0.14];
  } else if (dth) {
    // Death overs: classic IPL boundary ring (long-on/off, deep mid-wicket, deep cover/point)
    if (bSub.pow >= 82 || bSub.fin >= 82 || ts === "pow") {
      fz = [0.19, 0.25, 0.26, 0.12, 0.09, 0.09];
    } else if (tw === "wideW" || (!sp && (wSub.var >= 82 || wSub.clu >= 84))) {
      // Wide-off death plan: pack cover + point + third + straight
      fz = [0.24, 0.20, 0.14, 0.20, 0.07, 0.15];
    } else {
      fz = [0.20, 0.23, 0.22, 0.14, 0.10, 0.11];
    }
  } else if (sp) {
    // Middle-overs spin: protect down the ground + sweep/cow corner + sweeper cover
    fz = (pt === "dry" || pt === "slow")
      ? [0.21, 0.20, 0.22, 0.16, 0.12, 0.09]
      : [0.20, 0.24, 0.24, 0.13, 0.10, 0.09];
  } else {
    // Middle-overs pace: balanced off-side ring + mid-wicket/fine-leg bouncer cover
    fz = [0.21, 0.18, 0.20, 0.17, 0.12, 0.12];
  }
  // Short-ball trap vs pull/hook weakness or bouncy red pitch
  if (!sp && (tw === "shortW" || pt === "red")) {
    fz[2] += 0.08; fz[4] += 0.08; fz[0] -= 0.06; fz[5] -= 0.04;
  }
  // Wide-off trap vs off-side/wide weakness
  if (!sp && tw === "wideW") {
    fz[0] += 0.07; fz[3] += 0.06; fz[5] += 0.04; fz[4] -= 0.06;
  }
  // LHB slight shift to cover/point/leg (off-side drives/cuts + leg-side slog)
  if (isLHB) { fz[0] += 0.03; fz[3] += 0.03; fz[2] += 0.02; fz[5] -= 0.03; }
  const fldZones = normProbs(fz);

  /* ---- 5. BOWLING DELIVERY [good, bounce, york, slow, wide, stock, flight, arm, googly]
        + BOWLING LINE [off, st, leg] — TRUE BOWL-TO-YOUR-FIELD SYNERGY ---- */
  const legal = bowl != null ? legalDeliveries(api, m, inn, bowl) : (sp ? ["stock", "flight", "arm", "googly"] : ["good", "bounce", "york", "slow", "wide"]);
  const bw = new Array(ALL_DELS.length).fill(0.001);
  const bl = [0.56, 0.40, 0.04]; // [off, st, leg] — T20 cricket rarely bowls leg-stump gifts

  if (sp) {
    bw[DEL_IDX.stock] = 0.34;
    bw[DEL_IDX.flight] = 0.22;
    bw[DEL_IDX.arm] = 0.22;
    bw[DEL_IDX.googly] = 0.22;
    if (pt === "dry" || pt === "slow") { bw[DEL_IDX.flight] += 0.14; bw[DEL_IDX.stock] += 0.10; bw[DEL_IDX.googly] += 0.08; }
    if (dewAct || pt === "flat") { bw[DEL_IDX.arm] += 0.16; bw[DEL_IDX.googly] += 0.10; bw[DEL_IDX.flight] -= 0.10; }
    if (dth) { bw[DEL_IDX.arm] += 0.18; bw[DEL_IDX.googly] += 0.10; bw[DEL_IDX.flight] -= 0.12; }
    if (isFresh || tw === "spinW") { bw[DEL_IDX.googly] += 0.16; bw[DEL_IDX.flight] += 0.08; }
    if (ts === "spin" || bSub.spn >= 84) { bw[DEL_IDX.arm] += 0.12; bw[DEL_IDX.googly] += 0.10; bw[DEL_IDX.flight] -= 0.08; }
    // Spin line synced to field
    if (offOpen < -0.12) { bl[0] += 0.22; bl[1] -= 0.10; }
    else if (legOpen < -0.12 || isFresh || dth) { bl[1] += 0.22; bl[0] -= 0.08; }
  } else {
    bw[DEL_IDX.good] = 0.32;
    bw[DEL_IDX.bounce] = 0.16;
    bw[DEL_IDX.york] = 0.20;
    bw[DEL_IDX.slow] = 0.18;
    bw[DEL_IDX.wide] = 0.14;

    if (pp) {
      bw[DEL_IDX.good] += 0.24;
      bw[DEL_IDX.york] += 0.06;
      bw[DEL_IDX.wide] -= 0.08;
      bw[DEL_IDX.slow] -= 0.06;
      if (pt === "green") { bw[DEL_IDX.good] += 0.18; bl[0] += 0.14; }
    } else if (mid) {
      bw[DEL_IDX.good] += 0.10;
      bw[DEL_IDX.slow] += 0.14;
      bw[DEL_IDX.bounce] += 0.10;
      if (pt === "slow" || pt === "dry") bw[DEL_IDX.slow] += 0.18;
      if (pt === "red") bw[DEL_IDX.bounce] += 0.14;
    } else {
      // Death overs pace: yorkers, wide-off yorkers, slower balls
      bw[DEL_IDX.york] += 0.26;
      bw[DEL_IDX.wide] += 0.18;
      bw[DEL_IDX.slow] += 0.18;
      bw[DEL_IDX.good] -= 0.18;
      bw[DEL_IDX.bounce] -= 0.06;
      if (dewAct || pt === "flat") { bw[DEL_IDX.york] += 0.10; bw[DEL_IDX.wide] += 0.10; }
      if (pt === "slow" || pt === "dry") { bw[DEL_IDX.slow] += 0.14; }
    }

    // Batter weakness exploitation
    if (tw === "shortW") bw[DEL_IDX.bounce] += 0.22;
    if (tw === "yorkW") bw[DEL_IDX.york] += 0.22;
    if (tw === "wideW") { bw[DEL_IDX.wide] += 0.22; bl[0] += 0.18; }
    if (tw === "slowW") bw[DEL_IDX.slow] += 0.20;
    if (isFresh) { bw[DEL_IDX.good] += 0.14; bw[DEL_IDX.york] += 0.10; bl[1] += 0.12; }

    // BOWL-TO-YOUR-FIELD SYNERGY: match delivery & line to live field openness + ring
    if (offOpen < -0.14) {
      // Off-side is packed -> bowl wide-off / 4th-stump corridor!
      bl[0] += 0.26; bl[1] -= 0.12;
      bw[DEL_IDX.wide] += 0.14;
      bw[DEL_IDX.slow] += 0.06;
    } else if (legOpen < -0.14) {
      // Leg-side is packed -> attack stumps / body-line short ball!
      bl[1] += 0.24; bl[0] -= 0.10;
      bw[DEL_IDX.bounce] += 0.10;
      bw[DEL_IDX.york] += 0.10;
    }
    if (fld === "att") { bw[DEL_IDX.good] += 0.10; bw[DEL_IDX.york] += 0.06; bl[1] += 0.08; }
    if (fld === "death") { bw[DEL_IDX.york] += 0.10; bw[DEL_IDX.wide] += 0.08; bw[DEL_IDX.slow] += 0.06; }
  }

  // Mask illegal deliveries & discourage immediate exact repeat
  const hist0 = (bowl != null && inn.dh && inn.dh[bowl]) || [];
  const lastDel = hist0.length ? hist0[hist0.length - 1] : null;
  for (let i = 0; i < ALL_DELS.length; i++) {
    const d = ALL_DELS[i];
    if (!legal.includes(d)) bw[i] = 0.0005;
    else if (d === lastDel && legal.length > 1) bw[i] *= 0.72;
  }
  const bowlDel = normProbs(bw);
  const bowlLine = normProbs(bl);

  return { batIntent, batZone, bowlDel, bowlLine, fldMacro, fldZones };
}

/* ---------- Live Per-Match Bayesian Opponent Habit Model ---------- */
const OPP_MAP = new WeakMap();

function getOppMem(m) {
  let mem = OPP_MAP.get(m);
  if (!mem) {
    mem = { bat: {}, bowl: {} };
    OPP_MAP.set(m, mem);
  }
  return mem;
}

function phaseKey(api, m, inn) {
  const tb = api.TB(m, inn);
  return (inn.so || inn.B >= tb * 0.8) ? "d" : (inn.B < tb * 0.3 ? "p" : "m");
}

function recordBall(api, m, inn, intent, del) {
  if (!m || !inn) return;
  const mem = getOppMem(m);
  const ph = phaseKey(api, m, inn);
  const sp = inn.bow != null && api.isSpin(inn.bow) ? "s" : "p";
  if (inn.st != null && INT_IDX[intent] != null) {
    const bk = `${inn.st}:${ph}:${sp}`;
    const c = mem.bat[bk] || (mem.bat[bk] = [0, 0, 0, 0]);
    c[INT_IDX[intent]] += 1;
    const bkAll = `${inn.st}:all:${sp}`;
    const ca = mem.bat[bkAll] || (mem.bat[bkAll] = [0, 0, 0, 0]);
    ca[INT_IDX[intent]] += 1;
  }
  if (inn.bow != null && DEL_IDX[del] != null) {
    const wk = `${inn.bow}:${ph}`;
    const c = mem.bowl[wk] || (mem.bowl[wk] = new Array(ALL_DELS.length).fill(0));
    c[DEL_IDX[del]] += 1;
  }
}

/* Cross-match persistent human scouting seed (capped at 1.8 pseudo-counts so live match adapts fast) */
function seedOppMem(m, profile) {
  if (!m || !profile || typeof profile !== "object") return false;
  const mem = getOppMem(m);
  const capVec = (arr, len, maxSum) => {
    if (!Array.isArray(arr) || arr.length !== len) return null;
    let s = 0;
    for (let i = 0; i < len; i++) s += Math.max(0, Number(arr[i]) || 0);
    if (s <= 0) return null;
    const sc = Math.min(1, maxSum / s);
    return arr.map(v => +(Math.max(0, Number(v) || 0) * sc).toFixed(3));
  };
  if (profile.bat && typeof profile.bat === "object") {
    for (const [k, v] of Object.entries(profile.bat)) {
      const cv = capVec(v, INTENTS.length, 1.8);
      if (cv) mem.bat[k] = cv;
    }
  }
  if (profile.bowl && typeof profile.bowl === "object") {
    for (const [k, v] of Object.entries(profile.bowl)) {
      const cv = capVec(v, ALL_DELS.length, 1.8);
      if (cv) mem.bowl[k] = cv;
    }
  }
  return true;
}

function exportOppMem(m) {
  if (!m) return { bat: {}, bowl: {} };
  const mem = OPP_MAP.get(m);
  if (!mem) return { bat: {}, bowl: {} };
  const bat = {}, bowl = {};
  for (const [k, v] of Object.entries(mem.bat || {})) bat[k] = v.map(x => +Number(x || 0).toFixed(2));
  for (const [k, v] of Object.entries(mem.bowl || {})) bowl[k] = v.map(x => +Number(x || 0).toFixed(2));
  return { bat, bowl };
}

function predictBatterIntent(api, m, inn, W, x) {
  const prior = forwardPolicy(x, W && W.PB) || [0.15, 0.35, 0.32, 0.18];
  const mem = getOppMem(m);
  const ph = phaseKey(api, m, inn);
  const sp = inn.bow != null && api.isSpin(inn.bow) ? "s" : "p";
  const cSpec = mem.bat[`${inn.st}:${ph}:${sp}`];
  const cAll = mem.bat[`${inn.st}:all:${sp}`];
  const pseudo = 4.5;
  const out = new Array(4);
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const obs = diffCfg(m).oppAdapt ? ((cSpec ? cSpec[i] : 0) + 0.45 * (cAll ? cAll[i] : 0)) : 0;
    out[i] = prior[i] * pseudo + obs;
    sum += out[i];
  }
  for (let i = 0; i < 4; i++) out[i] /= (sum || 1);
  return out;
}

function predictBowlerDel(api, m, inn, W, x, legalDels) {
  const priorFull = forwardPolicy(x, W && W.PW) || new Array(ALL_DELS.length).fill(1 / ALL_DELS.length);
  const mem = getOppMem(m);
  const ph = phaseKey(api, m, inn);
  const c = mem.bowl[`${inn.bow}:${ph}`];
  const pseudo = 4.0;
  const out = {};
  let sum = 0;
  for (let i = 0; i < legalDels.length; i++) {
    const d = legalDels[i];
    const idx = DEL_IDX[d];
    const obs = (diffCfg(m).oppAdapt && c && idx != null) ? c[idx] : 0;
    const p = (idx != null ? priorFull[idx] : 0.1) * pseudo + obs;
    out[d] = p;
    sum += p;
  }
  for (let i = 0; i < legalDels.length; i++) out[legalDels[i]] /= (sum || 1);
  return out;
}

/* ---------- Side-Effect-Free Physics Shadow Wrapper ---------- */
function shadowProbs(api, m, inn, bat, bowl, intent, del, fldOverride, extraDh, extraDots, ln) {
  const sm = Object.assign({}, m, { ch: {}, _why: null });
  const dhClone = extraDh ? Object.assign({}, inn.dh, { [bowl]: extraDh }) : inn.dh;
  const sinn = Object.assign({}, inn, {
    fld: fldOverride || inn.fld,
    dots: extraDots != null ? extraDots : (inn.dots || 0),
    dh: dhClone
  });
  return api.ballProbs(sm, sinn, bat, bowl, intent, del, del, ln || "off");
}

/* ---------- Exact Expected Post-Ball Value (with Terminal Win/Loss) ---------- */
function evalPostBallV(api, m, inn, W, p, ovBase) {
  const totalBalls = Math.max(6, api.TB(m, inn));
  const B1 = (ovBase && ovBase.B != null ? ovBase.B : inn.B) + 1;
  const R0 = ovBase && ovBase.R != null ? ovBase.R : inn.R;
  const W0 = ovBase && ovBase.W != null ? ovBase.W : inn.W;
  const maxW = Math.max(1, (inn.xi ? inn.xi.length : 11) - 1);
  const isChase = api.chase(m);
  const tgt = isChase ? (m.tgt || 0) : 0;
  const tank = (ovBase && ovBase.tank) || bowlTankMetrics(api, m, inn, ovBase && ovBase.extraUsedId);

  const valFor = (addR, addW) => {
    const R1 = R0 + addR;
    const W1 = W0 + addW;
    if (isChase) {
      if (R1 >= tgt) return 1.0;
      if (W1 >= maxW || B1 >= totalBalls) {
        if (R1 === tgt - 1) return 0.5;
        return 0.0;
      }
    } else if (W1 >= maxW || B1 >= totalBalls) {
      const xEnd = encodeState(api, m, inn, {
        B: totalBalls, R: R1, W: W1,
        bat: ovBase && ovBase.bat, bowl: ovBase && ovBase.bowl,
        dots: 0, tank, nextBat: -1.5
      });
      return forwardValue(xEnd, W);
    }
    const nextBatId = addW ? (inn.xi && inn.xi[Math.min(inn.xi.length - 1, inn.nxt || 2)]) : (ovBase && ovBase.bat != null ? ovBase.bat : inn.st);
    const x1 = encodeState(api, m, inn, {
      B: B1, R: R1, W: W1,
      bat: nextBatId != null ? nextBatId : inn.st,
      bowl: ovBase && ovBase.bowl != null ? ovBase.bowl : inn.bow,
      bFaced: addW ? 0 : undefined,
      dots: addR === 0 && !addW ? (inn.dots || 0) + 1 : 0,
      tank,
      extraWkts: addW
    });
    return forwardValue(x1, W);
  };

  const pd = p.d || 0, p1 = p[1] || 0, p2 = p[2] || 0, p4 = p[4] || 0, p6 = p[6] || 0, pw = p.w || 0;
  const norm = pd + p1 + p2 + p4 + p6 + pw || 1;
  return (
    pd * valFor(0, 0) +
    p1 * valFor(1, 0) +
    p2 * valFor(2, 0) +
    p4 * valFor(4, 0) +
    p6 * valFor(6, 0) +
    pw * valFor(0, 1)
  ) / norm;
}

function legalDeliveries(api, m, inn, bowl) {
  const sp = api.isSpin(bowl);
  let dels = sp ? ["stock", "flight", "arm", "googly"] : ["good", "bounce", "york", "slow", "wide"];
  const h = (inn.dh && inn.dh[bowl]) || [];
  if (h.length >= 2 && h[h.length - 1] === h[h.length - 2]) {
    const blocked = h[h.length - 1];
    dels = dels.filter(d => d !== blocked);
  }
  if (!sp && (inn.bc || 0) >= 2) dels = dels.filter(d => d !== "bounce");
  if (m.tac && api.arsenal) {
    const ars = api.arsenal(bowl);
    if (sp) {
      if (!ars.includes("G")) dels = dels.filter(d => d !== "googly");
      if (!ars.includes("A")) dels = dels.filter(d => d !== "arm");
    } else {
      if (!ars.includes("Y")) dels = dels.filter(d => d !== "york");
      if (!ars.includes("B")) dels = dels.filter(d => d !== "bounce");
      if (!ars.includes("S")) dels = dels.filter(d => d !== "slow");
    }
  }
  if (!dels.length) dels = sp ? ["stock"] : ["good"];
  return dels;
}

function legalLinesFor(del) {
  if (del === "wide") return ["off"];
  return ["off", "st"];
}

function sampleWithTemp(items, scores, temp, rng) {
  if (items.length === 1) return { pick: items[0], probs: [1] };
  if (temp <= 1e-4) {
    let best = 0;
    for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
    const probs = items.map((_, i) => i === best ? 1 : 0);
    return { pick: items[best], probs };
  }
  const scaled = scores.map(s => s / temp);
  const probs = softmax(scaled);
  let r = rng();
  for (let i = 0; i < items.length; i++) {
    r -= probs[i];
    if (r <= 0) return { pick: items[i], probs };
  }
  return { pick: items[items.length - 1], probs };
}

/* ---------- 1. Situational Batting Intent & Gap-Finding Zone Search ---------- */
function getCoachDir(api, teamKey, opts) {
  if (!api || !api.coachDirective || !teamKey) return null;
  if (opts && opts.ignoreCoach) return null;
  try { return api.coachDirective(teamKey) || null; } catch (e) { return null; }
}

/* Phase 5: Full 651-Player International T20I + IPL Signature Player DNA Engine
   Tier 1: Universal T20I DNA Synthesizer (covers 100% of all 651 real + career + generated players)
   Tier 2: Curated International T20I & IPL Signature Overlay (phase tempo, shot zones, matchup profile) */
const T20I_PROFILES = {
  // Iconic Anchors & Chase Masters
  "Virat Kohli":          { batTag: "Anchor / Chase Master", eyeInNeed: 5, phase: { pp: 0.002, mid: 0.004, death: 0.011 }, zones: [0.09, 0.07, -0.02], bat: { def: 0.002, neu: 0.010, agg: 0.005, hard: -0.002 } },
  "Kane Williamson":      { batTag: "Anchor / Chase Master", eyeInNeed: 6, phase: { pp: -0.002, mid: 0.005, death: 0.006 }, zones: [0.10, 0.05, -0.04], bat: { def: 0.004, neu: 0.011, agg: 0.002, hard: -0.006 } },
  "KL Rahul":             { batTag: "Anchor / Chase Master", eyeInNeed: 5, phase: { pp: 0.001, mid: 0.003, death: 0.009 }, zones: [0.08, 0.06, 0.01], bat: { def: 0.002, neu: 0.009, agg: 0.004, hard: -0.003 } },
  "Shubman Gill":         { batTag: "Classic Opener",        eyeInNeed: 5, phase: { pp: 0.004, mid: 0.005, death: 0.009 }, zones: [0.09, 0.06, -0.01], bat: { def: 0.001, neu: 0.009, agg: 0.006, hard: -0.002 } },
  "Ruturaj Gaikwad":      { batTag: "Classic Opener",        eyeInNeed: 5, phase: { pp: 0.003, mid: 0.006, death: 0.008 }, zones: [0.09, 0.05, 0.00], bat: { def: 0.002, neu: 0.009, agg: 0.005, hard: -0.003 } },
  "Sai Sudharsan":        { batTag: "Classic Opener",        eyeInNeed: 5, phase: { pp: 0.002, mid: 0.006, death: 0.007 }, zones: [0.08, 0.06, 0.01], bat: { def: 0.002, neu: 0.010, agg: 0.004, hard: -0.004 } },
  "Steve Smith":          { batTag: "Anchor / Chase Master", eyeInNeed: 5, phase: { pp: -0.002, mid: 0.005, death: 0.006 }, zones: [0.02, 0.04, 0.08], bat: { def: 0.004, neu: 0.010, agg: 0.002, hard: -0.005 } },
  "Jacques Kallis":       { batTag: "Anchor / Chase Master", bowlTag: "Stock Seam", eyeInNeed: 6, phase: { pp: -0.002, mid: 0.004, death: 0.006 }, zones: [0.10, 0.06, -0.04] },
  "Sachin Tendulkar":     { batTag: "Classic Opener",        eyeInNeed: 5, phase: { pp: 0.005, mid: 0.005, death: 0.008 }, zones: [0.08, 0.09, -0.01] },
  "Michael Hussey":       { batTag: "Classic Opener",        eyeInNeed: 5, phase: { pp: 0.002, mid: 0.006, death: 0.009 }, zones: [0.08, 0.06, 0.01] },
  "Kumar Sangakkara":     { batTag: "Anchor / Chase Master", eyeInNeed: 5, phase: { pp: 0.003, mid: 0.005, death: 0.007 }, zones: [0.10, 0.05, -0.02] },
  "Mahela Jayawardene":   { batTag: "Anchor / Chase Master", eyeInNeed: 5, phase: { pp: 0.002, mid: 0.006, death: 0.006 }, zones: [0.11, 0.04, -0.03] },
  "Gautam Gambhir":       { batTag: "Classic Opener",        eyeInNeed: 4, phase: { pp: 0.005, mid: 0.005, death: 0.006 }, zones: [0.06, 0.05, 0.04] },
  "Shikhar Dhawan":       { batTag: "Classic Opener",        eyeInNeed: 4, phase: { pp: 0.006, mid: 0.004, death: 0.007 }, zones: [0.09, 0.04, 0.02] },
  "Faf du Plessis":       { batTag: "Classic Opener",        eyeInNeed: 4, phase: { pp: 0.006, mid: 0.005, death: 0.008 }, zones: [0.07, 0.06, 0.02] },
  "Hashim Amla":          { batTag: "Classic Opener",        eyeInNeed: 5, phase: { pp: 0.003, mid: 0.005, death: 0.006 }, zones: [0.05, 0.06, 0.05] },
  "Aiden Markram":        { batTag: "Anchor / Chase Master", bowlTag: "Matchup Off-Spin", eyeInNeed: 4, phase: { pp: 0.003, mid: 0.005, death: 0.008 }, zones: [0.08, 0.06, 0.00] },
  "Shai Hope":            { batTag: "Anchor / Chase Master", eyeInNeed: 5, phase: { pp: 0.001, mid: 0.005, death: 0.007 }, zones: [0.08, 0.06, -0.01] },

  // Powerplay Bashers & Explosive Openers
  "Rohit Sharma":         { batTag: "PP Basher", eyeInNeed: 3, phase: { pp: 0.012, mid: 0.005, death: 0.009 }, zones: [0.02, 0.05, 0.09], bat: { def: -0.005, neu: 0.001, agg: 0.009, hard: 0.009 } },
  "Travis Head":          { batTag: "PP Basher", eyeInNeed: 2, phase: { pp: 0.014, mid: 0.007, death: 0.008 }, zones: [0.08, 0.04, 0.05], bat: { def: -0.007, neu: -0.001, agg: 0.010, hard: 0.011 } },
  "Chris Gayle":          { batTag: "PP Basher", eyeInNeed: 3, phase: { pp: 0.012, mid: 0.008, death: 0.010 }, zones: [0.01, 0.09, 0.08], bat: { def: -0.006, neu: -0.002, agg: 0.009, hard: 0.013 } },
  "Jos Buttler":          { batTag: "PP Basher", eyeInNeed: 3, phase: { pp: 0.011, mid: 0.006, death: 0.011 }, zones: [0.06, 0.05, 0.06], bat: { def: -0.005, neu: 0.002, agg: 0.009, hard: 0.009 } },
  "Yashasvi Jaiswal":     { batTag: "PP Basher", eyeInNeed: 2, phase: { pp: 0.013, mid: 0.006, death: 0.008 }, zones: [0.07, 0.04, 0.06], bat: { def: -0.006, neu: 0.000, agg: 0.010, hard: 0.010 } },
  "Abhishek Sharma":      { batTag: "PP Basher", bowlTag: "Control / Dart Spin", eyeInNeed: 1, phase: { pp: 0.015, mid: 0.008, death: 0.008 }, zones: [0.04, 0.09, 0.05], spinCrusher: true },
  "Phil Salt":            { batTag: "PP Basher", eyeInNeed: 2, phase: { pp: 0.014, mid: 0.006, death: 0.008 }, zones: [0.06, 0.05, 0.06] },
  "David Warner":         { batTag: "PP Basher", eyeInNeed: 3, phase: { pp: 0.011, mid: 0.006, death: 0.009 }, zones: [0.08, 0.05, 0.04] },
  "Virender Sehwag":      { batTag: "PP Basher", eyeInNeed: 1, phase: { pp: 0.015, mid: 0.008, death: 0.008 }, zones: [0.09, 0.06, 0.01] },
  "Adam Gilchrist":       { batTag: "PP Basher", eyeInNeed: 2, phase: { pp: 0.013, mid: 0.006, death: 0.008 }, zones: [0.04, 0.06, 0.08] },
  "Brendon McCullum":     { batTag: "PP Basher", eyeInNeed: 2, phase: { pp: 0.014, mid: 0.006, death: 0.008 }, zones: [0.05, 0.05, 0.07] },
  "Sanath Jayasuriya":    { batTag: "PP Basher", bowlTag: "Control / Dart Spin", eyeInNeed: 2, phase: { pp: 0.014, mid: 0.005, death: 0.007 }, zones: [0.08, 0.04, 0.06] },
  "Sunil Narine":         { batTag: "PP Basher", bowlTag: "Mystery Spin", eyeInNeed: 1, phase: { pp: 0.015, mid: 0.004, death: 0.005 }, zones: [0.02, 0.08, 0.07], bowl: { googly: 0.013, arm: 0.011, stock: 0.006 } },
  "Quinton de Kock":      { batTag: "PP Basher", eyeInNeed: 3, phase: { pp: 0.011, mid: 0.005, death: 0.008 }, zones: [0.05, 0.04, 0.08] },
  "Ishan Kishan":         { batTag: "PP Basher", eyeInNeed: 2, phase: { pp: 0.011, mid: 0.004, death: 0.008 }, zones: [0.06, 0.04, 0.07] },
  "Matthew Hayden":       { batTag: "PP Basher", eyeInNeed: 3, phase: { pp: 0.011, mid: 0.006, death: 0.007 }, zones: [0.03, 0.09, 0.05] },
  "Chris Lynn":           { batTag: "PP Basher", eyeInNeed: 2, phase: { pp: 0.013, mid: 0.006, death: 0.007 }, zones: [0.02, 0.08, 0.08] },
  "Aaron Finch":          { batTag: "PP Basher", eyeInNeed: 3, phase: { pp: 0.010, mid: 0.005, death: 0.007 }, zones: [0.05, 0.05, 0.06] },
  "Prabhsimran Singh":    { batTag: "PP Basher", eyeInNeed: 2, phase: { pp: 0.012, mid: 0.005, death: 0.007 }, zones: [0.05, 0.05, 0.06] },
  "Vaibhav Suryavanshi":  { batTag: "PP Basher", eyeInNeed: 1, phase: { pp: 0.014, mid: 0.006, death: 0.007 }, zones: [0.04, 0.06, 0.07] },

  // 360° Innovators
  "Suryakumar Yadav":     { batTag: "360° Innovator", eyeInNeed: 2, phase: { pp: 0.008, mid: 0.011, death: 0.012 }, zones: [0.05, 0.02, 0.11], bat: { def: -0.005, neu: 0.002, agg: 0.011, hard: 0.009 } },
  "AB de Villiers":       { batTag: "360° Innovator", eyeInNeed: 3, phase: { pp: 0.007, mid: 0.010, death: 0.015 }, zones: [0.07, 0.06, 0.08], bat: { def: -0.004, neu: 0.003, agg: 0.010, hard: 0.011 } },
  "Glenn Maxwell":        { batTag: "360° Innovator", bowlTag: "Matchup Off-Spin", eyeInNeed: 1, phase: { pp: 0.008, mid: 0.011, death: 0.011 }, zones: [0.08, 0.03, 0.08], spinCrusher: true },
  "Rishabh Pant":         { batTag: "360° Innovator", eyeInNeed: 3, phase: { pp: 0.006, mid: 0.009, death: 0.012 }, zones: [0.04, 0.05, 0.10] },
  "Sanju Samson":         { batTag: "360° Innovator", eyeInNeed: 3, phase: { pp: 0.009, mid: 0.008, death: 0.009 }, zones: [0.07, 0.07, 0.04], spinCrusher: true },
  "Kevin Pietersen":      { batTag: "360° Innovator", eyeInNeed: 3, phase: { pp: 0.007, mid: 0.009, death: 0.010 }, zones: [0.06, 0.07, 0.06] },
  "Tillakaratne Dilshan": { batTag: "360° Innovator", eyeInNeed: 2, phase: { pp: 0.011, mid: 0.006, death: 0.007 }, zones: [0.06, 0.04, 0.08] },
  "Dewald Brevis":        { batTag: "360° Innovator", eyeInNeed: 2, phase: { pp: 0.008, mid: 0.009, death: 0.010 }, zones: [0.05, 0.06, 0.07] },
  "Harry Brook":          { batTag: "360° Innovator", eyeInNeed: 2, phase: { pp: 0.008, mid: 0.009, death: 0.011 }, zones: [0.08, 0.06, 0.04] },
  "Josh Inglis":          { batTag: "360° Innovator", eyeInNeed: 2, phase: { pp: 0.009, mid: 0.008, death: 0.009 }, zones: [0.07, 0.04, 0.07] },

  // Spin Destroyers & Middle-Overs Enforcers
  "Heinrich Klaasen":     { batTag: "Spin Destroyer", eyeInNeed: 2, phase: { pp: 0.004, mid: 0.012, death: 0.013 }, zones: [0.02, 0.10, 0.08], spinCrusher: true, bat: { def: -0.006, neu: 0.000, agg: 0.010, hard: 0.011 } },
  "Nicholas Pooran":      { batTag: "Spin Destroyer", eyeInNeed: 2, phase: { pp: 0.006, mid: 0.012, death: 0.013 }, zones: [0.03, 0.09, 0.08], spinCrusher: true },
  "Shivam Dube":          { batTag: "Spin Destroyer", bowlTag: "Stock Seam", eyeInNeed: 2, phase: { pp: 0.002, mid: 0.012, death: 0.010 }, zones: [0.00, 0.11, 0.07], spinCrusher: true },
  "Suresh Raina":         { batTag: "Spin Destroyer", eyeInNeed: 3, phase: { pp: 0.008, mid: 0.010, death: 0.009 }, zones: [0.04, 0.07, 0.08], spinCrusher: true },
  "Shreyas Iyer":         { batTag: "Spin Destroyer", eyeInNeed: 4, phase: { pp: 0.003, mid: 0.009, death: 0.009 }, zones: [0.05, 0.09, 0.03], spinCrusher: true },
  "Rajat Patidar":        { batTag: "Spin Destroyer", eyeInNeed: 3, phase: { pp: 0.005, mid: 0.011, death: 0.009 }, zones: [0.04, 0.10, 0.04], spinCrusher: true },
  "Tilak Varma":          { batTag: "Spin Destroyer", eyeInNeed: 3, phase: { pp: 0.005, mid: 0.009, death: 0.010 }, zones: [0.05, 0.07, 0.06], spinCrusher: true },
  "Riyan Parag":          { batTag: "Spin Destroyer", eyeInNeed: 3, phase: { pp: 0.004, mid: 0.009, death: 0.010 }, zones: [0.04, 0.08, 0.06], spinCrusher: true },

  // Death Finishers
  "MS Dhoni":             { batTag: "Death Finisher", eyeInNeed: 4, phase: { pp: -0.004, mid: -0.002, death: 0.016 }, zones: [0.04, 0.08, 0.08], bat: { def: 0.002, neu: 0.005, agg: 0.005, hard: 0.009 } },
  "Rinku Singh":          { batTag: "Death Finisher", eyeInNeed: 3, phase: { pp: -0.002, mid: 0.003, death: 0.015 }, zones: [0.05, 0.07, 0.07], bat: { def: -0.002, neu: 0.004, agg: 0.008, hard: 0.010 } },
  "Kieron Pollard":       { batTag: "Death Finisher", bowlTag: "Cutter / Slower-Ball", eyeInNeed: 3, phase: { pp: -0.002, mid: 0.004, death: 0.016 }, zones: [0.01, 0.10, 0.08] },
  "David Miller":         { batTag: "Death Finisher", eyeInNeed: 3, phase: { pp: -0.002, mid: 0.004, death: 0.014 }, zones: [0.03, 0.08, 0.08] },
  "Tim David":            { batTag: "Death Finisher", eyeInNeed: 2, phase: { pp: 0.000, mid: 0.005, death: 0.015 }, zones: [0.02, 0.10, 0.07] },
  "Shimron Hetmyer":      { batTag: "Death Finisher", eyeInNeed: 2, phase: { pp: 0.000, mid: 0.005, death: 0.014 }, zones: [0.03, 0.07, 0.09] },
  "Dinesh Karthik":       { batTag: "Death Finisher", eyeInNeed: 2, phase: { pp: 0.000, mid: 0.003, death: 0.014 }, zones: [0.08, 0.04, 0.06] },
  "Tristan Stubbs":       { batTag: "Death Finisher", eyeInNeed: 2, phase: { pp: 0.002, mid: 0.006, death: 0.014 }, zones: [0.06, 0.07, 0.06] },
  "Shashank Singh":       { batTag: "Death Finisher", eyeInNeed: 2, phase: { pp: 0.001, mid: 0.005, death: 0.013 }, zones: [0.05, 0.07, 0.06] },
  "Dhruv Jurel":          { batTag: "Death Finisher", eyeInNeed: 3, phase: { pp: 0.000, mid: 0.004, death: 0.012 }, zones: [0.06, 0.06, 0.05] },

  // Power Enforcers & Impact All-Rounders
  "Hardik Pandya":        { batTag: "Power Enforcer", bowlTag: "Hit-the-Deck / Express", eyeInNeed: 3, phase: { pp: 0.002, mid: 0.006, death: 0.013 }, zones: [0.03, 0.09, 0.07], bowl: { bounce: 0.011, slow: 0.009, good: 0.006 } },
  "Andre Russell":        { batTag: "Power Enforcer", bowlTag: "Hit-the-Deck / Express", eyeInNeed: 2, phase: { pp: 0.003, mid: 0.007, death: 0.015 }, zones: [0.02, 0.10, 0.08], bowl: { bounce: 0.010, york: 0.010, slow: 0.009 } },
  "Shane Watson":         { batTag: "Power Enforcer", bowlTag: "Hit-the-Deck / Express", eyeInNeed: 3, phase: { pp: 0.010, mid: 0.006, death: 0.009 }, zones: [0.04, 0.08, 0.07] },
  "Yuvraj Singh":         { batTag: "Power Enforcer", bowlTag: "Control / Dart Spin", eyeInNeed: 3, phase: { pp: 0.004, mid: 0.009, death: 0.012 }, zones: [0.02, 0.08, 0.09] },
  "Yusuf Pathan":         { batTag: "Power Enforcer", eyeInNeed: 2, phase: { pp: 0.004, mid: 0.009, death: 0.012 }, zones: [0.01, 0.09, 0.09] },
  "Ben Stokes":           { batTag: "Power Enforcer", bowlTag: "Hit-the-Deck / Express", eyeInNeed: 3, phase: { pp: 0.005, mid: 0.006, death: 0.011 }, zones: [0.05, 0.07, 0.06] },
  "Marcus Stoinis":       { batTag: "Power Enforcer", bowlTag: "Cutter / Slower-Ball", eyeInNeed: 3, phase: { pp: 0.005, mid: 0.006, death: 0.012 }, zones: [0.03, 0.09, 0.07] },
  "Mitchell Marsh":       { batTag: "Power Enforcer", bowlTag: "Hit-the-Deck / Express", eyeInNeed: 2, phase: { pp: 0.010, mid: 0.007, death: 0.009 }, zones: [0.04, 0.09, 0.06] },
  "Cameron Green":        { batTag: "Power Enforcer", bowlTag: "Hit-the-Deck / Express", eyeInNeed: 3, phase: { pp: 0.007, mid: 0.007, death: 0.010 }, zones: [0.05, 0.09, 0.04] },
  "Glenn Phillips":       { batTag: "Power Enforcer", eyeInNeed: 2, phase: { pp: 0.005, mid: 0.008, death: 0.012 }, zones: [0.05, 0.07, 0.07] },
  "Andrew Symonds":       { batTag: "Power Enforcer", eyeInNeed: 2, phase: { pp: 0.005, mid: 0.008, death: 0.011 }, zones: [0.04, 0.09, 0.06] },
  "Nitish Kumar Reddy":   { batTag: "Power Enforcer", bowlTag: "Stock Seam", eyeInNeed: 3, phase: { pp: 0.004, mid: 0.007, death: 0.010 }, zones: [0.05, 0.08, 0.05] },

  // Elite Death Yorkers & Sling Pacers
  "Jasprit Bumrah":       { batTag: "Tailender", bowlTag: "Death Yorker", bowl: { york: 0.015, slow: 0.010, bounce: 0.008, good: 0.007 } },
  "Lasith Malinga":       { batTag: "Tailender", bowlTag: "Death Yorker", bowl: { york: 0.016, slow: 0.011, wide: 0.006 } },
  "Matheesha Pathirana":  { batTag: "Tailender", bowlTag: "Death Yorker", bowl: { york: 0.015, slow: 0.010, wide: 0.007 } },
  "Arshdeep Singh":       { batTag: "Tailender", bowlTag: "Death Yorker", bowl: { york: 0.013, good: 0.009, wide: 0.008 } },
  "T Natarajan":          { batTag: "Tailender", bowlTag: "Death Yorker", bowl: { york: 0.015, wide: 0.008, slow: 0.007 } },

  // Elite New-Ball Swing & Seam Pacers
  "Trent Boult":          { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.013, york: 0.008, wide: 0.006 } },
  "Mitchell Starc":       { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.011, york: 0.012, bounce: 0.008 } },
  "Mohammed Siraj":       { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.012, bounce: 0.008, york: 0.006 } },
  "Deepak Chahar":        { batTag: "Handy Lower-Order", bowlTag: "New-Ball Swing", bowl: { good: 0.013, slow: 0.008, wide: 0.006 } },
  "Bhuvneshwar Kumar":    { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.013, york: 0.010, slow: 0.008 } },
  "Mohammed Shami":       { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.014, bounce: 0.008, york: 0.007 } },
  "Dale Steyn":           { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.014, bounce: 0.010, york: 0.009 } },
  "Josh Hazlewood":       { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.014, bounce: 0.009, wide: 0.007 } },
  "Glenn McGrath":        { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.015, wide: 0.009, bounce: 0.006 } },
  "Zaheer Khan":          { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.012, slow: 0.010, york: 0.008 } },
  "Shaun Pollock":        { batTag: "Handy Lower-Order", bowlTag: "New-Ball Swing", bowl: { good: 0.014, slow: 0.008 } },
  "Marco Jansen":         { batTag: "Handy Lower-Order", bowlTag: "New-Ball Swing", bowl: { good: 0.012, bounce: 0.011 } },
  "Khaleel Ahmed":        { batTag: "Tailender", bowlTag: "New-Ball Swing", bowl: { good: 0.011, slow: 0.008 } },

  // Hit-the-Deck / Express & Cutter Specialists
  "Pat Cummins":          { batTag: "Handy Lower-Order", bowlTag: "Hit-the-Deck / Express", bowl: { good: 0.011, bounce: 0.011, slow: 0.009 } },
  "Kagiso Rabada":        { batTag: "Tailender", bowlTag: "Hit-the-Deck / Express", bowl: { bounce: 0.011, good: 0.010, york: 0.009 } },
  "Jofra Archer":         { batTag: "Handy Lower-Order", bowlTag: "Hit-the-Deck / Express", bowl: { bounce: 0.013, york: 0.011, good: 0.008 } },
  "Mark Wood":            { batTag: "Tailender", bowlTag: "Hit-the-Deck / Express", bowl: { bounce: 0.014, good: 0.010, york: 0.007 } },
  "Lockie Ferguson":      { batTag: "Tailender", bowlTag: "Hit-the-Deck / Express", bowl: { bounce: 0.012, slow: 0.009, york: 0.008 } },
  "Mayank Yadav":         { batTag: "Tailender", bowlTag: "Hit-the-Deck / Express", bowl: { bounce: 0.014, good: 0.010 } },
  "Brett Lee":            { batTag: "Handy Lower-Order", bowlTag: "Hit-the-Deck / Express", bowl: { bounce: 0.012, good: 0.010, york: 0.010 } },
  "Mitchell Johnson":     { batTag: "Handy Lower-Order", bowlTag: "Hit-the-Deck / Express", bowl: { bounce: 0.014, good: 0.009, york: 0.008 } },
  "Dwayne Bravo":         { batTag: "Handy Lower-Order", bowlTag: "Cutter / Slower-Ball", bowl: { slow: 0.016, wide: 0.010, york: 0.008 } },
  "Mustafizur Rahman":    { batTag: "Tailender", bowlTag: "Cutter / Slower-Ball", bowl: { slow: 0.016, wide: 0.009, york: 0.007 } },
  "Harshal Patel":        { batTag: "Handy Lower-Order", bowlTag: "Cutter / Slower-Ball", bowl: { slow: 0.015, wide: 0.009, york: 0.007 } },

  // Mystery, Wrist & Control Spinners
  "Rashid Khan":          { batTag: "Handy Lower-Order", bowlTag: "Mystery Spin", bowl: { googly: 0.015, arm: 0.010, stock: 0.007 } },
  "Varun Chakravarthy":   { batTag: "Tailender", bowlTag: "Mystery Spin", bowl: { googly: 0.015, arm: 0.010, flight: 0.006 } },
  "Muttiah Muralitharan": { batTag: "Tailender", bowlTag: "Mystery Spin", bowl: { googly: 0.015, flight: 0.011, arm: 0.008 } },
  "Noor Ahmad":           { batTag: "Tailender", bowlTag: "Mystery Spin", bowl: { googly: 0.014, arm: 0.009 } },
  "Yuzvendra Chahal":     { batTag: "Tailender", bowlTag: "Attacking Wrist Spin", bowl: { flight: 0.014, googly: 0.010, stock: 0.006 } },
  "Kuldeep Yadav":        { batTag: "Tailender", bowlTag: "Attacking Wrist Spin", bowl: { googly: 0.013, flight: 0.012, arm: 0.007 } },
  "Shane Warne":          { batTag: "Handy Lower-Order", bowlTag: "Attacking Wrist Spin", bowl: { flight: 0.015, googly: 0.010, stock: 0.008 } },
  "Wanindu Hasaranga":    { batTag: "Handy Lower-Order", bowlTag: "Attacking Wrist Spin", bowl: { googly: 0.014, flight: 0.010 } },
  "Imran Tahir":          { batTag: "Tailender", bowlTag: "Attacking Wrist Spin", bowl: { googly: 0.014, flight: 0.010 } },
  "Ravi Bishnoi":         { batTag: "Tailender", bowlTag: "Attacking Wrist Spin", bowl: { googly: 0.014, arm: 0.010 } },
  "Adil Rashid":          { batTag: "Handy Lower-Order", bowlTag: "Attacking Wrist Spin", bowl: { googly: 0.013, flight: 0.012 } },
  "Axar Patel":           { batTag: "Spin Destroyer", bowlTag: "Control / Dart Spin", bowl: { arm: 0.014, stock: 0.010, flight: 0.005 }, spinCrusher: true },
  "Ravindra Jadeja":      { batTag: "Death Finisher", bowlTag: "Control / Dart Spin", bowl: { arm: 0.014, stock: 0.010, flight: 0.005 }, phase: { pp: 0.000, mid: 0.004, death: 0.011 } },
  "Washington Sundar":    { batTag: "Handy Lower-Order", bowlTag: "Matchup Off-Spin", bowl: { arm: 0.012, stock: 0.010 } },
  "Mitchell Santner":     { batTag: "Handy Lower-Order", bowlTag: "Control / Dart Spin", bowl: { arm: 0.013, flight: 0.009, stock: 0.009 } },
  "Krunal Pandya":        { batTag: "Handy Lower-Order", bowlTag: "Control / Dart Spin", bowl: { arm: 0.013, stock: 0.009 } },
  "Daniel Vettori":       { batTag: "Handy Lower-Order", bowlTag: "Control / Dart Spin", bowl: { arm: 0.013, flight: 0.010, stock: 0.009 } },
  "Shakib Al Hasan":      { batTag: "Balanced / Floater", bowlTag: "Control / Dart Spin", bowl: { arm: 0.013, flight: 0.009, stock: 0.009 } },
  "R Ashwin":             { batTag: "Handy Lower-Order", bowlTag: "Matchup Off-Spin", bowl: { arm: 0.012, flight: 0.010, googly: 0.009 } },
  "Harbhajan Singh":      { batTag: "Handy Lower-Order", bowlTag: "Matchup Off-Spin", bowl: { arm: 0.011, flight: 0.010, stock: 0.008 } },
  "Anil Kumble":          { batTag: "Tailender", bowlTag: "Attacking Wrist Spin", bowl: { arm: 0.013, googly: 0.010, stock: 0.009 } }
};

function getPlayerDNA(api, idx) {
  if (!api || idx == null) {
    return {
      batTag: "Balanced / Floater", bowlTag: "Stock Seam",
      bat: { def: 0, neu: 0, agg: 0, hard: 0 }, bowl: {},
      phase: { pp: 0, mid: 0, death: 0 }, zones: [0, 0, 0],
      eyeInNeed: 4, composure: 75, spinCrusher: false,
      lh: false, bowlLh: false, strength: "", weakness: "", t20iTier: "synthesized"
    };
  }
  const name = api.playerName ? api.playerName(idx) : "";
  const batSk = api.batSkill ? api.batSkill(idx) : 70;
  const bowlSk = api.bowlSkill ? api.bowlSkill(idx) : 50;
  const sub = api.getSubStats ? api.getSubStats(idx) : { bat: { tim: batSk, pow: batSk, spn: batSk, fin: batSk }, bowl: { mov: bowlSk, ctl: bowlSk, var: bowlSk, clu: bowlSk } };
  const tr = api.traits ? (api.traits(idx) || []) : [];
  const sp = api.special ? api.special(idx) : null;
  const st = api.style ? (api.style(idx) || {}) : {};
  const at = api.attr ? (api.attr(idx) || {}) : {};
  const shots = api.batShots ? (api.batShots(idx) || {}) : {};
  const ars = api.arsenal ? (api.arsenal(idx) || []) : [];
  const bp = api.bowlPhase ? api.bowlPhase(idx) : "MID";
  const isOpen = api.isOpener ? !!api.isOpener(idx) : false;
  const isSpinBowler = api.isSpin ? !!api.isSpin(idx) : !!st.spin;
  const lh = st.lh != null ? !!st.lh : (api.isLHB ? !!api.isLHB(idx) : false);
  const bowlLh = !!st.bowlLh;
  const b = sub.bat || {}, w = sub.bowl || {};
  const tim = b.tim || batSk, pow = b.pow || batSk, spn = b.spn || batSk, fin = b.fin || batSk;
  const mov = w.mov || bowlSk, ctl = w.ctl || bowlSk, vr = w.var || bowlSk, clu = w.clu || bowlSk;

  // --- 1. Skill-Gated T20I Batting Archetype ---
  let batTag = "Balanced / Floater";
  const bat = { def: 0, neu: 0, agg: 0, hard: 0 };
  let phase = { pp: 0.002, mid: 0.003, death: 0.005 };
  let zones = [0.02, 0.02, 0.02];
  let eyeInNeed = 4;
  let spinCrusher = batSk >= 68 && (spn >= 85 || (tr[0] === "spin" && spn >= 78));

  if (batSk < 52) {
    batTag = "Tailender";
    bat.def = 0.010; bat.neu = 0.008; bat.agg = -0.008; bat.hard = -0.012;
    phase = { pp: -0.006, mid: -0.006, death: 0.004 };
    zones = [0.03, 0.02, -0.01];
    eyeInNeed = 6;
    spinCrusher = false;
  } else if (batSk < 68) {
    batTag = "Handy Lower-Order";
    bat.def = 0.002; bat.neu = 0.006; bat.agg = 0.002; bat.hard = -0.004;
    phase = { pp: -0.002, mid: 0.001, death: 0.007 };
    zones = [0.02, 0.04, 0.03];
    eyeInNeed = 4;
  } else if (st.sig === "scoop" || st.sig === "rsweep" || st.up || (shots.ramp && at.flex && (pow >= 84 || tr[0] === "wide"))) {
    batTag = "360° Innovator";
    bat.agg = 0.009; bat.hard = 0.008; bat.neu = 0.002; bat.def = -0.005;
    phase = { pp: 0.007, mid: 0.009, death: 0.012 };
    zones = [0.06, 0.03, 0.09];
    eyeInNeed = 2;
  } else if (st.sig === "heli" || (!isOpen && tr[0] === "york" && fin >= 84) || (!isOpen && fin >= 87 && fin >= tim + 3)) {
    batTag = "Death Finisher";
    bat.neu = 0.004; bat.agg = 0.007; bat.hard = 0.010; bat.def = -0.003;
    phase = { pp: -0.002, mid: 0.003, death: 0.015 };
    zones = [0.03, 0.08, 0.07];
    eyeInNeed = 3;
  } else if (isOpen && ((at.pw || 65) >= 74 || pow >= 87 || st.sig === "slog" || tr[0] === "pow" || tr[0] === "short")) {
    batTag = "PP Basher";
    bat.agg = 0.010; bat.hard = 0.010; bat.def = -0.006;
    phase = { pp: 0.013, mid: 0.006, death: 0.008 };
    zones = [0.05, 0.06, 0.06];
    eyeInNeed = 2;
  } else if (isOpen) {
    batTag = "Classic Opener";
    bat.neu = 0.008; bat.agg = 0.005; bat.def = 0.002; bat.hard = -0.002;
    phase = { pp: 0.005, mid: 0.005, death: 0.008 };
    zones = [0.08, 0.06, 0.01];
    eyeInNeed = 5;
  } else if ((tr[0] === "spin" && spn >= 80) || (spn >= 88 && pow >= 84)) {
    batTag = "Spin Destroyer";
    bat.agg = 0.009; bat.hard = 0.008; bat.def = -0.004;
    phase = { pp: 0.004, mid: 0.011, death: 0.010 };
    zones = [0.02, 0.10, 0.07];
    eyeInNeed = 2;
    spinCrusher = true;
  } else if ((tim >= 83 && (tim >= pow + 2 || (at.rt || 65) >= 70)) || st.sig === "class") {
    batTag = "Anchor / Chase Master";
    bat.neu = 0.010; bat.def = 0.003; bat.agg = 0.003; bat.hard = -0.004;
    phase = { pp: 0.001, mid: 0.005, death: 0.008 };
    zones = [0.09, 0.06, -0.02];
    eyeInNeed = 5;
  } else if (pow >= 84 || (at.pw || 65) >= 75 || tr[0] === "pow" || st.sig === "slog") {
    batTag = "Power Enforcer";
    bat.agg = 0.008; bat.hard = 0.010; bat.def = -0.005;
    phase = { pp: 0.005, mid: 0.007, death: 0.012 };
    zones = [0.03, 0.08, 0.07];
    eyeInNeed = 2;
  }

  // --- 2. Strictly Split Pace vs. Spin Bowling Archetype ---
  let bowlTag = "Non-Bowler";
  const bowl = {};
  if (bowlSk >= 48) {
    if (isSpinBowler) {
      if (st.act === "mystery" || (sp && sp.d === "googly") || (ars.includes("G") && vr >= 82)) {
        bowlTag = "Mystery Spin";
        bowl.googly = 0.013; bowl.arm = 0.009; bowl.flight = 0.006;
      } else if ((sp && sp.d === "flight") || (ars.includes("F") && !bowlLh && vr >= 80)) {
        bowlTag = "Attacking Wrist Spin";
        bowl.flight = 0.012; bowl.googly = 0.010; bowl.stock = 0.005;
      } else if ((sp && sp.d === "arm") || (bowlLh && !ars.includes("G")) || ((at.ct || 65) >= 74 && ctl >= 80)) {
        bowlTag = "Control / Dart Spin";
        bowl.arm = 0.012; bowl.stock = 0.009; bowl.flight = 0.004;
      } else if (vr >= 76 || ctl >= 76) {
        bowlTag = "Matchup Off-Spin";
        bowl.arm = 0.010; bowl.flight = 0.008; bowl.stock = 0.007;
      } else {
        bowlTag = "Stock Spin";
        bowl.stock = 0.007; bowl.arm = 0.006;
      }
    } else {
      if (st.act === "sling" || (bp === "DEATH" && ((sp && sp.d === "york") || (at.dt || 60) >= 75 || clu >= 86))) {
        bowlTag = "Death Yorker";
        bowl.york = 0.014; bowl.slow = 0.009; bowl.wide = 0.006;
      } else if (bp === "PP" || (sp && sp.n) || (mov >= 86 && (at.dt || 60) < 74)) {
        bowlTag = "New-Ball Swing";
        bowl.good = 0.012; bowl.york = 0.007; bowl.wide = 0.005;
      } else if ((sp && sp.d === "slow") || (ars.includes("C") && vr >= 82 && mov < 84)) {
        bowlTag = "Cutter / Slower-Ball";
        bowl.slow = 0.014; bowl.wide = 0.008; bowl.york = 0.006;
      } else if ((sp && sp.d === "bounce") || mov >= 80 || bp === "DEATH") {
        bowlTag = "Hit-the-Deck / Express";
        bowl.bounce = 0.011; bowl.good = 0.009; bowl.slow = 0.007;
      } else {
        bowlTag = "Stock Seam";
        bowl.good = 0.008; bowl.slow = 0.005;
      }
    }
  }

  // --- 3. Apply Curated International T20I Overlay if available ---
  const ov = name && T20I_PROFILES[name];
  let t20iTier = "synthesized";
  if (ov) {
    t20iTier = "curated";
    if (ov.batTag && (batSk >= 46 || ov.batTag === "Tailender")) batTag = ov.batTag;
    if (ov.bowlTag && bowlSk >= 48 && ((isSpinBowler && /Spin/.test(ov.bowlTag)) || (!isSpinBowler && !/Spin/.test(ov.bowlTag)))) bowlTag = ov.bowlTag;
    if (ov.eyeInNeed != null) eyeInNeed = ov.eyeInNeed;
    if (ov.spinCrusher != null) spinCrusher = ov.spinCrusher;
    if (ov.phase) phase = ov.phase;
    if (ov.zones) zones = ov.zones;
    if (ov.bat) Object.assign(bat, ov.bat);
    if (ov.bowl) Object.assign(bowl, ov.bowl);
  }

  const composure = Math.round(ctl * 0.55 + clu * 0.45);
  return {
    batTag, bowlTag, bat, bowl, phase, zones,
    eyeInNeed, composure, spinCrusher, lh, bowlLh,
    strength: tr[0] || "", weakness: tr[1] || "", t20iTier
  };
}

function pickIntent(api, m, inn, W, opts) {
  const o = opts || {};
  const rng = o.rng || Math.random;
  if (inn.st == null || inn.bow == null) return { pick: "neu", probs: [0.1, 0.5, 0.3, 0.1] };

  const x = encodeState(api, m, inn);
  const batPrior = forwardPolicy(x, W && W.PB) || [0.10, 0.34, 0.36, 0.20];
  const t20 = t20TeacherTargets(api, m, inn);
  const dels = legalDeliveries(api, m, inn, inn.bow);
  const bowlPred = predictBowlerDel(api, m, inn, W, x, dels);
  const linePrior = forwardPolicy(x, W && W.PWL) || [0.62, 0.33, 0.05];
  const tank = bowlTankMetrics(api, m, inn);

  const qVals = new Array(INTENTS.length);
  const priorW = o.priorWeight != null ? o.priorWeight : 0.009;
  const tacW = o.tacWeight != null ? o.tacWeight : 0.007;
  const cDir = getCoachDir(api, inn.bat, o);
  const pDNA = getPlayerDNA(api, inn.st);
  const stRec = (inn.bt && inn.bt[inn.st]) ? inn.bt[inn.st] : { r: 0, b: 0 };
  const isBowSpin = api.isSpin(inn.bow);
  const totalB = Math.max(6, api.TB(m, inn));
  const remB = Math.max(1, totalB - inn.B);
  const rrrNow = api.chase(m) ? Math.max(0, ((m.tgt || 0) - inn.R) * 6 / remB) : 8.0;
  const needsEyeIn = (stRec.b < pDNA.eyeInNeed) && rrrNow < 10.5 && remB > 12;

  // Tailender strike-farming check on ball 6 of an over (ballIdx === 5)
  const isOverEnd = (inn.B % 6) === 5 && remB >= 2;
  const stSk = api.batSkill(inn.st);
  const nsSk = inn.ns != null ? api.batSkill(inn.ns) : stSk;
  const farmStrike = isOverEnd && stSk >= 74 && (stSk - nsSk) >= 16;

  for (let i = 0; i < INTENTS.length; i++) {
    const intent = INTENTS[i];
    let ev = 0, pSingle = 0;
    for (let j = 0; j < dels.length; j++) {
      const del = dels[j];
      const wDel = bowlPred[del] || 0;
      if (wDel < 0.01) continue;
      const ln = del === "wide" ? "off" : (linePrior[1] > linePrior[0] ? "st" : "off");
      const p = shadowProbs(api, m, inn, inn.st, inn.bow, intent, del, null, null, null, ln);
      ev += wDel * evalPostBallV(api, m, inn, W, p, { tank });
      pSingle += wDel * ((p[1] || 0) + (p[3] || 0));
    }
    const cNudge = (cDir && cDir.bat && cDir.bat[intent]) ? clamp(cDir.bat[intent] * 0.45, -0.018, 0.018) : 0;
    let dnaNudge = (pDNA.bat && pDNA.bat[intent]) ? pDNA.bat[intent] : 0;
    const phNow = (!inn.so && inn.B < totalB * 0.3) ? "pp" : ((inn.so || inn.B >= totalB * 0.78) ? "death" : "mid");
    const phBias = (pDNA.phase && pDNA.phase[phNow]) || 0;
    if (intent === "agg" || intent === "hard") dnaNudge += phBias * 0.65;
    else if (intent === "def" || intent === "neu") dnaNudge -= phBias * 0.35;
    if (isBowSpin && pDNA.spinCrusher && (intent === "agg" || intent === "hard")) dnaNudge += 0.008;
    if (needsEyeIn) {
      if (intent === "neu") dnaNudge += 0.007;
      else if (intent === "hard") dnaNudge -= 0.009;
    }
    dnaNudge = clamp(dnaNudge, -0.016, 0.016);
    const strikeBonus = farmStrike ? clamp(pSingle * 0.022, 0, 0.014) : 0;
    qVals[i] = ev
      + priorW * Math.log(Math.max(0.02, batPrior[i]))
      + tacW * Math.log(Math.max(0.015, t20.batIntent[i]))
      + cNudge
      + dnaNudge
      + strikeBonus;
  }

  // Phase 3: 2-ball batting lookahead on top 2 intents (hard & legend)
  const lookahead = o.lookahead != null ? o.lookahead : diffCfg(m).lookahead;
  if (lookahead && remB >= 2 && ((inn.B % 6) < 5)) {
    const top2 = INTENTS.map((_, i) => i).sort((a, b) => qVals[b] - qVals[a]).slice(0, 2);
    for (let t = 0; t < top2.length; t++) {
      const i1 = top2[t];
      let best2 = -1e9;
      for (let i2 = 0; i2 < INTENTS.length; i2++) {
        let ev2 = 0;
        for (let j = 0; j < dels.length; j++) {
          const del = dels[j];
          const wDel = bowlPred[del] || 0;
          if (wDel < 0.05) continue;
          const ln = del === "wide" ? "off" : (linePrior[1] > linePrior[0] ? "st" : "off");
          const p2 = shadowProbs(api, m, inn, inn.st, inn.bow, INTENTS[i2], del, null, null, null, ln);
          ev2 += wDel * evalPostBallV(api, m, inn, W, p2, { B: inn.B + 1, tank });
        }
        if (ev2 > best2) best2 = ev2;
      }
      if (best2 > -1e8) qVals[i1] = qVals[i1] * 0.78 + best2 * 0.22;
    }
  }

  const temp = o.temp != null ? o.temp : diffCfg(m).temp;
  const res = sampleWithTemp(INTENTS, qVals, temp, rng);
  return { pick: res.pick, probs: res.probs, x, qVals };
}

function pickBatZone(api, m, inn, W, ballLine, opts) {
  const o = opts || {};
  const rng = o.rng || Math.random;
  const x = encodeState(api, m, inn);
  const prior = forwardPolicy(x, W && W.PBZ) || [0.36, 0.28, 0.36];
  const t20 = t20TeacherTargets(api, m, inn);
  const offOpen = x[39] || 0, legOpen = x[40] || 0, strOpen = x[41] || 0;
  // Respect ball line strictly (prevent unrealistic across-the-line heaves) while finding live field gaps
  const lineBonus = ballLine === "off"
    ? [0.28, 0.08, -0.34]
    : ballLine === "leg"
      ? [-0.34, 0.08, 0.28]
      : [0.04, 0.12, 0.06];
  const pDNA = inn.st != null ? getPlayerDNA(api, inn.st) : null;
  const dz = (pDNA && Array.isArray(pDNA.zones)) ? pDNA.zones : [0, 0, 0];
  const scores = [
    Math.log(Math.max(0.05, prior[0])) * 0.38 + Math.log(Math.max(0.05, t20.batZone[0])) * 0.22 + offOpen * 0.55 + lineBonus[0] + clamp(dz[0] || 0, -0.14, 0.14),
    Math.log(Math.max(0.05, prior[1])) * 0.38 + Math.log(Math.max(0.05, t20.batZone[1])) * 0.22 + strOpen * 0.55 + lineBonus[1] + clamp(dz[1] || 0, -0.14, 0.14),
    Math.log(Math.max(0.05, prior[2])) * 0.38 + Math.log(Math.max(0.05, t20.batZone[2])) * 0.22 + legOpen * 0.55 + lineBonus[2] + clamp(dz[2] || 0, -0.14, 0.14)
  ];
  const res = sampleWithTemp(BAT_ZONES, scores, o.temp != null ? o.temp : 0.20, rng);
  return { pick: res.pick, probs: res.probs, x };
}

/* ---------- 2. Bowl-to-Your-Field Delivery + Line Search (with 2-Ball Lookahead) ---------- */
function pickDelivery(api, m, inn, W, opts) {
  const o = opts || {};
  const rng = o.rng || Math.random;
  const bowl = inn.bow;
  if (bowl == null || inn.st == null) return { pick: "good", line: "off", probs: [1], lineProbs: [1, 0, 0] };

  const dels = legalDeliveries(api, m, inn, bowl);
  const x = encodeState(api, m, inn);
  const bowlPriorFull = forwardPolicy(x, W && W.PW) || new Array(ALL_DELS.length).fill(1 / ALL_DELS.length);
  const linePriorFull = forwardPolicy(x, W && W.PWL) || [0.60, 0.35, 0.05];
  const t20 = t20TeacherTargets(api, m, inn);
  const batPred = predictBatterIntent(api, m, inn, W, x);
  const tank = bowlTankMetrics(api, m, inn);
  const lookahead = o.lookahead != null ? o.lookahead : diffCfg(m).lookahead;
  const priorW = o.priorWeight != null ? o.priorWeight : 0.009;
  const tacW = o.tacWeight != null ? o.tacWeight : 0.008;
  const cDir = getCoachDir(api, inn.bowl, o);
  const bDNA = getPlayerDNA(api, bowl);
  const stDNA = getPlayerDNA(api, inn.st);
  const stWeak = stDNA.weakness || "";
  const isBowlSpin = api.isSpin ? api.isSpin(bowl) : false;
  const hist0 = (inn.dh && inn.dh[bowl]) || [];
  const lastDel = hist0.length ? hist0[hist0.length - 1] : null;
  const lastHitHard = (inn.lastR != null && inn.lastR >= 4) && bDNA.composure >= 78;

  const scores1 = new Array(dels.length);
  const bestLineForDel = new Array(dels.length);
  const lineAgg = [0, 0, 0];
  const lineCnt = [0, 0, 0];

  for (let j = 0; j < dels.length; j++) {
    const del = dels[j];
    const lns = legalLinesFor(del);
    const prDel = bowlPriorFull[DEL_IDX[del]] || 0.1;
    const tDel = t20.bowlDel[DEL_IDX[del]] || 0.1;
    let bestSc = -1e9, bestLn = lns[0];

    for (let li = 0; li < lns.length; li++) {
      const ln = lns[li];
      let evBat = 0;
      for (let i = 0; i < INTENTS.length; i++) {
        const wInt = batPred[i];
        if (wInt < 0.01) continue;
        const p = shadowProbs(api, m, inn, inn.st, bowl, INTENTS[i], del, null, null, null, ln);
        evBat += wInt * evalPostBallV(api, m, inn, W, p, { tank });
      }
      const prLn = linePriorFull[LINE_IDX[ln]] || 0.3;
      const tLn = t20.bowlLine[LINE_IDX[ln]] || 0.3;
      const cNudge = (cDir && cDir.bowl && cDir.bowl[del]) ? clamp(cDir.bowl[del] * 0.45, -0.018, 0.018) : 0;
      let hunt = 0;
      if (stWeak === "shortW" && del === "bounce") hunt += 0.009;
      else if (stWeak === "yorkW" && del === "york") hunt += 0.009;
      else if (stWeak === "slowW" && del === "slow") hunt += 0.009;
      else if (stWeak === "wideW" && del === "wide") hunt += 0.008;
      else if (stWeak === "spinW" && isBowlSpin && (del === "googly" || del === "flight")) hunt += 0.007;
      else if (stWeak === "paceW" && !isBowlSpin && (del === "good" || del === "bounce")) hunt += 0.007;
      if (!isBowlSpin && bDNA.bowlLh && !stDNA.lh && del === "good" && inn.B < api.TB(m, inn) * 0.3) hunt += 0.005;
      const dnaBowl = clamp(((bDNA.bowl && bDNA.bowl[del]) || 0) + hunt, -0.016, 0.016);
      const selfCorr = (lastHitHard && lastDel === del) ? -0.014 : 0;
      const sc = -evBat
        + priorW * Math.log(Math.max(0.02, prDel))
        + (priorW * 0.65) * Math.log(Math.max(0.02, prLn))
        + tacW * Math.log(Math.max(0.02, tDel))
        + (tacW * 0.80) * Math.log(Math.max(0.02, tLn))
        + cNudge
        + dnaBowl
        + selfCorr;
      const lIdx = LINE_IDX[ln];
      lineAgg[lIdx] += sc;
      lineCnt[lIdx] += 1;
      if (sc > bestSc) { bestSc = sc; bestLn = ln; }
    }
    scores1[j] = bestSc;
    bestLineForDel[j] = bestLn;
  }

  // Step 2: 2-ball setup lookahead on top 3 candidates (hard & legend)
  const finalScores = scores1.slice();
  const canLook2 = lookahead && (api.TB(m, inn) - inn.B) >= 2 && ((inn.B % 6) < 5);
  if (canLook2) {
    const ranked = dels.map((_, j) => j).sort((a, b) => scores1[b] - scores1[a]).slice(0, Math.min(3, dels.length));
    for (let r = 0; r < ranked.length; r++) {
      const j = ranked[r];
      const del1 = dels[j];
      const hist1 = hist0.concat(del1);
      const dots1 = (inn.dots || 0) + 1;
      let bestNext = -1e9;
      for (let k = 0; k < dels.length; k++) {
        const del2 = dels[k];
        if (hist1.length >= 2 && hist1[hist1.length - 1] === del2 && hist1[hist1.length - 2] === del2) continue;
        const ln2 = bestLineForDel[k] || "off";
        let ev2 = 0;
        for (let i = 0; i < INTENTS.length; i++) {
          const wInt = batPred[i];
          if (wInt < 0.05) continue;
          const p2 = shadowProbs(api, m, inn, inn.st, bowl, INTENTS[i], del2, null, hist1, dots1, ln2);
          ev2 += wInt * evalPostBallV(api, m, inn, W, p2, { B: inn.B + 1, tank });
        }
        if (-ev2 > bestNext) bestNext = -ev2;
      }
      if (bestNext > -1e8) {
        finalScores[j] = scores1[j] * 0.72 + bestNext * 0.28;
      }
    }
  }

  const temp = o.temp != null ? o.temp : diffCfg(m).temp;
  const res = sampleWithTemp(dels, finalScores, temp, rng);
  const chosenIdx = dels.indexOf(res.pick);
  const chosenLine = chosenIdx >= 0 ? (bestLineForDel[chosenIdx] || "off") : "off";

  const lineMeans = [
    lineCnt[0] ? lineAgg[0] / lineCnt[0] : -1,
    lineCnt[1] ? lineAgg[1] / lineCnt[1] : -1,
    lineCnt[2] ? lineAgg[2] / lineCnt[2] : -2
  ];
  const lineProbs = softmax(lineMeans.map((v, i) => (lineCnt[i] ? v / Math.max(0.008, temp) : -20)));

  return { pick: res.pick, line: chosenLine, probs: res.probs, lineProbs, dels, x, scores: finalScores };
}

/* ---------- 3. Proactive IPL/T20I Fielding Macro + 6-Zone Trap Geometry ---------- */
function pickFieldFull(api, m, inn, W, opts) {
  const o = opts || {};
  const rng = o.rng || Math.random;
  const fa = api.fieldsAllowed(m, inn);
  if (!fa || fa.length <= 1) return { pick: (fa && fa[0]) || "bal", probs: [1], allowed: fa || ["bal"], x: null };
  const bowlId = o.bowl != null ? o.bowl : (inn.bow != null ? inn.bow : (inn.bx && inn.bx[0]));
  if (inn.st == null || bowlId == null) return { pick: fa[0], probs: fa.map((_, i) => i === 0 ? 1 : 0), allowed: fa, x: null };

  const x = encodeState(api, m, inn, { bowl: bowlId });
  const fldPrior = forwardPolicy(x, W && W.PF) || [0.22, 0.34, 0.28, 0.16];
  const t20 = t20TeacherTargets(api, m, inn, { bowl: bowlId });
  const batPred = predictBatterIntent(api, m, inn, W, x);
  const dels = legalDeliveries(api, m, inn, bowlId);
  const bowlPred = predictBowlerDel(api, m, inn, W, x, dels);
  const linePrior = forwardPolicy(x, W && W.PWL) || [0.60, 0.35, 0.05];
  const bestLn = linePrior[1] > linePrior[0] ? "st" : "off";
  const tank = bowlTankMetrics(api, m, inn);
  const priorW = o.priorWeight != null ? o.priorWeight : 0.012;
  const tacW = o.tacWeight != null ? o.tacWeight : 0.010;
  const cDir = getCoachDir(api, inn.bowl, o);

  const topDels = dels.slice().sort((a, b) => (bowlPred[b] || 0) - (bowlPred[a] || 0)).slice(0, 2);
  let wSum = 0;
  for (let k = 0; k < topDels.length; k++) wSum += (bowlPred[topDels[k]] || 0.5);

  const stRec = inn.bt && inn.bt[inn.st] ? inn.bt[inn.st] : { r: 0, b: 0 };
  const isSetBatter = (stRec.b >= 8 || stRec.r >= 20) && (api.batSkill(inn.st) >= 62);
  const totalBalls = Math.max(6, api.TB(m, inn));
  const isMid = !inn.so && inn.B >= totalBalls * 0.3 && inn.B < totalBalls * 0.8;

  const scores = new Array(fa.length);
  for (let f = 0; f < fa.length; f++) {
    const fld = fa[f];
    let evBat = 0;
    for (let k = 0; k < topDels.length; k++) {
      const del = topDels[k];
      const wd = (bowlPred[del] || 0.5) / (wSum || 1);
      const ln = del === "wide" ? "off" : bestLn;
      for (let i = 0; i < INTENTS.length; i++) {
        const wi = batPred[i];
        if (wi < 0.04) continue;
        const p = shadowProbs(api, m, inn, inn.st, bowlId, INTENTS[i], del, fld, null, null, ln);
        evBat += wd * wi * evalPostBallV(api, m, inn, W, p, { tank });
      }
    }
    const pr = fldPrior[FLD_IDX[fld]] || 0.25;
    const tPr = t20.fldMacro[FLD_IDX[fld]] || 0.25;
    const setPen = (isMid && isSetBatter && fld === "att") ? 0.018 : 0;
    const cFld = (cDir && cDir.field && cDir.field[fld]) ? clamp(cDir.field[fld] * 0.50, -0.015, 0.015) : 0;
    scores[f] = -evBat
      + priorW * Math.log(Math.max(0.02, pr))
      + tacW * Math.log(Math.max(0.02, tPr))
      - setPen
      + cFld;
  }

  const temp = o.temp != null ? o.temp : diffCfg(m).temp * 0.75;
  const res = sampleWithTemp(fa, scores, temp, rng);
  return { pick: res.pick, probs: res.probs, allowed: fa, x, scores };
}

function pickField(api, m, inn, W, opts) {
  return pickFieldFull(api, m, inn, W, opts).pick;
}

function pickFieldZones(api, m, inn, W) {
  if (!W || !W.PFZ || !inn || inn.st == null || inn.bow == null) return null;
  const x = encodeState(api, m, inn);
  const nnProbs = forwardPolicy(x, W.PFZ);
  if (!nnProbs) return null;
  const t20 = t20TeacherTargets(api, m, inn);
  // Blend learned PFZ neural head (65%) with proactive IPL/T20I 6-zone trap geometry (35%)
  const probs = new Array(FLD_ZONES.length);
  const out = {};
  for (let i = 0; i < FLD_ZONES.length; i++) {
    probs[i] = nnProbs[i] * 0.65 + t20.fldZones[i] * 0.35;
    out[FLD_ZONES[i]] = probs[i] * 90;
  }
  return { weights: out, probs, x };
}

/* ---------- 4. IPL/T20I Phase-Aware Bowler Selection Search ---------- */
function pickBowler(api, m, inn, W, opts) {
  const o = opts || {};
  const rng = o.rng || Math.random;
  const e = api.eligible(m, inn);
  if (!e || e.length <= 1) return e ? e[0] : null;
  if (inn.st == null) return e[0];

  const q = api.quota(m), N = api.TB(m, inn) / 6, overNow = Math.floor(inn.B / 6), oversLeft = N - overNow;
  const used = id => (inn.bw && inn.bw[id]) ? Math.floor(inn.bw[id].b / 6) : 0;
  const rem = id => Math.max(0, q - used(id));
  const feasible = id => {
    const Rm = oversLeft - 1;
    if (Rm <= 0) return true;
    let cap = 0;
    for (let k = 0; k < inn.bx.length; k++) {
      const j = inn.bx[k];
      const c = rem(j) - (j === id ? 1 : 0);
      if (c > 0) cap += Math.min(c, j === id ? Math.floor(Rm / 2) : Math.ceil(Rm / 2));
    }
    return cap >= Rm;
  };
  const frontE = api.isFrontlineBowler ? e.filter(api.isFrontlineBowler) : [];
  const frontCap = frontE.reduce((s, id) => s + rem(id), 0);
  const candBase = (frontCap >= oversLeft && frontE.length) ? frontE : e;
  const feas = candBase.filter(feasible);
  const pool = feas.length ? feas : candBase;
  if (pool.length === 1) return pool[0];

  const totalBalls = Math.max(6, api.TB(m, inn));
  const pp = !inn.so && inn.B < totalBalls * 0.3;
  const dth = !!(inn.so || inn.B >= totalBalls * 0.8);
  const mid = !pp && !dth;
  const pt = (m && m.pitch) || "bal";
  const dewAct = !!(m && m.dew && (m.cur % 2 === 1));
  const hasFrontPaceInPool = pool.some(id => !api.isSpin(id) && (!api.isFrontlineBowler || api.isFrontlineBowler(id)));
  const deathLeftOvers = Math.max(0, N - Math.max(Math.ceil(N * 0.8), overNow));
  const cDir = getCoachDir(api, inn.bowl, o);

  const scores = new Array(pool.length);
  for (let b = 0; b < pool.length; b++) {
    const cand = pool[b];
    const tankAfter = bowlTankMetrics(api, m, inn, cand);
    const xCand = encodeState(api, m, inn, { bowl: cand, tank: tankAfter, extraUsedId: cand });
    const batPred = predictBatterIntent(api, m, inn, W, xCand);
    const dels = legalDeliveries(api, m, inn, cand);
    const bowlPred = predictBowlerDel(api, m, inn, W, xCand, dels);
    const topDels = dels.slice().sort((a, b2) => (bowlPred[b2] || 0) - (bowlPred[a] || 0)).slice(0, 2);
    let wdSum = 0;
    for (let k = 0; k < topDels.length; k++) wdSum += (bowlPred[topDels[k]] || 0.5);

    let expRuns = 0, expWkt = 0;
    for (let k = 0; k < topDels.length; k++) {
      const del = topDels[k];
      const wd = (bowlPred[del] || 0.5) / (wdSum || 1);
      for (let i = 0; i < INTENTS.length; i++) {
        const wi = batPred[i];
        if (wi < 0.04) continue;
        const p = shadowProbs(api, m, inn, inn.st, cand, INTENTS[i], del);
        const rBall = (p[1] || 0) + 2 * (p[2] || 0) + 4 * (p[4] || 0) + 6 * (p[6] || 0);
        expRuns += wd * wi * rBall;
        expWkt += wd * wi * (p.w || 0);
      }
    }
    const overRuns = Math.round(expRuns * 6);
    const p1W = clamp(1 - Math.pow(1 - clamp(expWkt, 0, 0.5), 6), 0, 0.92);
    const nextB = Math.min(totalBalls, inn.B + 6);

    const evalOverEnd = (addW) => {
      const R1 = inn.R + overRuns, W1 = inn.W + addW;
      const maxW = Math.max(1, (inn.xi ? inn.xi.length : 11) - 1);
      if (api.chase(m)) {
        if (R1 >= (m.tgt || 0)) return 1.0;
        if (W1 >= maxW || nextB >= totalBalls) return R1 === (m.tgt || 0) - 1 ? 0.5 : 0.0;
      }
      const xAfter = encodeState(api, m, inn, {
        B: nextB, R: R1, W: W1,
        bowl: cand, tank: tankAfter, extraUsedId: cand, extraWkts: addW
      });
      return forwardValue(xAfter, W);
    };

    const evBatOver = (1 - p1W) * evalOverEnd(0) + p1W * evalOverEnd(1);

    // IPL/T20I Phase Rotation Bonus (calibrated so Expectimax remains primary)
    const bPh = api.bowlPhase ? api.bowlPhase(cand) : "MID";
    const isSp = api.isSpin(cand);
    const sk = api.bowlSkill(cand);
    const wSub = api.getSubStats ? api.getSubStats(cand).bowl : { mov: sk, ctl: sk, var: sk, clu: sk };
    let phBonus = 0;
    if (pp) {
      if (bPh === "PP") phBonus += 0.010;
      if (!isSp && wSub.mov >= 82) phBonus += 0.006;
      // Preserve death specialist's last over for the death phase if other options exist
      if (bPh === "DEATH" && deathLeftOvers >= 1 && rem(cand) <= 1 && pool.length > 1) phBonus -= 0.014;
    } else if (mid) {
      if (isSp && !dewAct && (pt === "dry" || pt === "slow" || pt === "bal")) phBonus += 0.009;
      if (bPh === "MID") phBonus += 0.005;
      if (bPh === "DEATH" && deathLeftOvers >= 1 && rem(cand) <= 1 && pool.length > 1) phBonus -= 0.014;
    } else if (dth) {
      if (bPh === "DEATH") phBonus += 0.014;
      if (!isSp && wSub.clu >= 84) phBonus += 0.008;
      if (isSp && hasFrontPaceInPool && !(pt === "dry" && sk >= 88)) phBonus -= 0.012;
    }
    const cRot = cDir ? clamp(isSp ? (cDir.spinBias || 0) : (cDir.paceBias || 0), -0.014, 0.014) : 0;
    const cDNA = getPlayerDNA(api, cand);
    const sDNA = getPlayerDNA(api, inn.st);
    let muBonus = 0;
    if (pp && cDNA.bowlTag === "New-Ball Swing") muBonus += 0.006;
    if (dth && (cDNA.bowlTag === "Death Yorker" || cDNA.bowlTag === "Cutter / Slower-Ball")) muBonus += 0.007;
    if (mid && (cDNA.bowlTag === "Mystery Spin" || cDNA.bowlTag === "Control / Dart Spin" || cDNA.bowlTag === "Attacking Wrist Spin") && !dewAct) muBonus += 0.005;
    if (isSp && sDNA.weakness === "spinW") muBonus += 0.006;
    if (cDNA.bowlTag === "Matchup Off-Spin" && sDNA.lh) muBonus += 0.006;
    if (!isSp && cDNA.bowlLh && !sDNA.lh && pp) muBonus += 0.005;
    scores[b] = -evBatOver + phBonus + cRot + clamp(muBonus, -0.012, 0.014);
  }

  const temp = o.temp != null ? o.temp : diffCfg(m).temp * 0.6;
  return sampleWithTemp(pool, scores, temp, rng).pick;
}

/* ---------- 5. Situational Next-Batter Selection (incl. L/R & Impact Batters) ---------- */
function pickNextBat(api, m, inn, W, yetCands, impCands, opts) {
  if (!yetCands || !yetCands.length) return null;

  const bowl = inn.bow;
  const tank = bowlTankMetrics(api, m, inn);
  const totalBalls = Math.max(6, api.TB(m, inn));
  const B = inn.B || 0, ballsLeft = Math.max(0, totalBalls - B);
  const pp = !inn.so && B < totalBalls * 0.3;
  const dth = !!(inn.so || B >= totalBalls * 0.8);
  const isSp = bowl != null && api.isSpin(bowl);
  const nsLHB = (inn.ns != null && api.isLHB) ? !!api.isLHB(inn.ns) : null;
  const earlyCollapse = (pp && inn.W >= 2) || (inn.W >= 4 && ballsLeft >= 24);

  const scoreOne = (cand) => {
    const x = encodeState(api, m, inn, { bat: cand, bFaced: 0, tank });
    let v = forwardValue(x, W);
    if (bowl != null) {
      const dels = legalDeliveries(api, m, inn, bowl);
      const bowlPred = predictBowlerDel(api, m, inn, W, x, dels);
      const batPrior = forwardPolicy(x, W && W.PB) || [0.10, 0.34, 0.36, 0.20];
      const topDel = dels.slice().sort((a, b) => (bowlPred[b] || 0) - (bowlPred[a] || 0))[0];
      let ev = 0;
      for (let i = 0; i < INTENTS.length; i++) {
        if (batPrior[i] < 0.05) continue;
        const p = shadowProbs(api, m, inn, cand, bowl, INTENTS[i], topDel);
        ev += batPrior[i] * evalPostBallV(api, m, inn, W, p, { bat: cand, tank });
      }
      v = v * 0.45 + ev * 0.55;
    }
    // IPL/T20I batting-order matchup bonuses
    const bSub = api.getSubStats ? api.getSubStats(cand).bat : null;
    if (bSub) {
      if (dth && (bSub.fin >= 80 || bSub.pow >= 82)) v += 0.014;
      if (!pp && !dth && isSp && bSub.spn >= 82) v += 0.011;
      if (earlyCollapse && bSub.tim >= 82) v += 0.010;
    }
    if (nsLHB != null && api.isLHB && !!api.isLHB(cand) !== nsLHB) v += 0.006;
    return v;
  };

  const activePool = yetCands.slice(0, Math.min(4, yetCands.length));
  const scores = activePool.map(scoreOne);
  let bestIdx = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[bestIdx]) bestIdx = i;
  let bestPick = activePool[bestIdx], bestVal = scores[bestIdx];

  if (impCands && impCands.length && inn.W >= 3) {
    for (let i = 0; i < impCands.length; i++) {
      const sv = scoreOne(impCands[i]);
      if (sv > bestVal + 0.012) { bestVal = sv; bestPick = impCands[i]; }
    }
  }
  return bestPick;
}

/* ---------- 6. Impact Bowler Decision ---------- */
function pickImpactBowler(api, m, inn, W, impCands, currentBestId) {
  if (!impCands || !impCands.length || currentBestId == null) return null;
  const evalCand = (candId, isImp) => {
    const tankAfter = bowlTankMetrics(api, m, inn, isImp ? null : candId);
    const x = encodeState(api, m, inn, { bowl: candId, tank: tankAfter });
    const batPred = predictBatterIntent(api, m, inn, W, x);
    const dels = legalDeliveries(api, m, inn, candId);
    const bowlPred = predictBowlerDel(api, m, inn, W, x, dels);
    const topDel = dels.slice().sort((a, b) => (bowlPred[b] || 0) - (bowlPred[a] || 0))[0];
    let evBat = 0;
    for (let i = 0; i < INTENTS.length; i++) {
      if (batPred[i] < 0.05) continue;
      const p = shadowProbs(api, m, inn, inn.st, candId, INTENTS[i], topDel);
      evBat += batPred[i] * evalPostBallV(api, m, inn, W, p, { bowl: candId, tank: tankAfter });
    }
    return -evBat;
  };
  const baseScore = evalCand(currentBestId, false);
  let bestImp = null, bestScore = baseScore + 0.008;
  for (let i = 0; i < impCands.length; i++) {
    const s = evalCand(impCands[i], true);
    if (s > bestScore) { bestScore = s; bestImp = impCands[i]; }
  }
  return bestImp;
}

/* ---------- Module Exports (Node + Browser UMD) ---------- */
const AlphaCr = {
  IN_DIM, INTENTS, BAT_ZONES, ALL_DELS, BOWL_LINES, FIELDS, FLD_ZONES,
  DEL_IDX, INT_IDX, LINE_IDX, FLD_IDX, FZONE_IDX, BZONE_IDX,
  createEmptyWeights, forwardValue, forwardPolicy,
  encodeState, t20TeacherTargets, recordBall, seedOppMem, exportOppMem, getPlayerDNA, T20I_PROFILES,
  pickIntent, pickBatZone, pickDelivery, pickField, pickFieldFull, pickFieldZones,
  pickBowler, pickNextBat, pickImpactBowler,
  shadowProbs, evalPostBallV
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = AlphaCr;
} else if (typeof window !== "undefined") {
  window.AlphaCr = AlphaCr;
}
