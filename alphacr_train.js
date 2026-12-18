"use strict";
/* ============================================================================
   ALPHACR_TRAIN.JS — Real IPL & T20I Teacher + Diverse Self-Play Trainer (v2.5)
   ----------------------------------------------------------------------------
   Usage:
     node alphacr_train.js                  # Full IPL/T20I Teacher Pre-Train + Diverse Self-Play + A/B
     node alphacr_train.js --bench 80       # Benchmark saved alphacr_w.json vs rules
     node alphacr_train.js train            # Server idle child: train 1 candidate from AC_CUR -> AC_OUT
     node alphacr_train.js bench 24 10      # Server idle child: swapped-side A/B AC_CAND vs AC_CUR
   ============================================================================ */

const fs = require("fs");
const path = require("path");
const { P, NREAL: _NR } = require("./public/data.js");
const M = require("./match.js");
const AlphaCr = require("./alphacr.js");

const NREAL = _NR || P.length;
const WEIGHTS_FILE = path.join(__dirname, "alphacr_w.json");
const PITCHES = ["bal", "flat", "green", "dry", "red", "slow"];

/* ---------- Helper: Build Two Balanced Realistic IPL / T20I Squads ---------- */
function randomSquads() {
  const wk = [], bat = [], ar = [], bowl = [];
  for (let i = 0; i < NREAL; i++) {
    const r = P[i][1];
    if (r === "WK") wk.push(i);
    else if (r === "BAT") bat.push(i);
    else if (r === "AR") ar.push(i);
    else bowl.push(i);
  }
  const shuf = a => {
    const c = a.slice();
    for (let i = c.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = c[i]; c[i] = c[j]; c[j] = t;
    }
    return c;
  };
  const W = shuf(wk), B = shuf(bat), A = shuf(ar), O = shuf(bowl);
  const mk = off => [
    ...W.slice(off * 2, off * 2 + 2),
    ...B.slice(off * 5, off * 5 + 5),
    ...A.slice(off * 3, off * 3 + 3),
    ...O.slice(off * 5, off * 5 + 5)
  ];
  return [mk(0), mk(1)];
}

/* ---------- Helper: Play One Complete Headless Match ---------- */
function playMatch(opts) {
  const o = opts || {};
  const squads = o.squads || randomSquads();
  const ov = o.ov || 10;
  const pitch = o.pitch || PITCHES[Math.floor(Math.random() * PITCHES.length)];
  const xiA = M.bestXI(squads[0]), xiB = M.bestXI(squads[1]);
  let now = 100000;
  const m = M.createMatch("ac_" + Math.random().toString(36).slice(2, 7), "A", "B", ov, 20, xiA, xiB, now, "", squads[0], squads[1], true, 0);
  m.pitch = pitch;
  m.dew = o.dew != null ? o.dew : (Math.random() < 0.35);
  m.lvl = o.lvl || "legend";
  if (o.alphaCr) m.alphaCr = o.alphaCr;
  if (o.acOpts) m.acOpts = o.acOpts;
  if (o.acFast != null) m.acFast = o.acFast;
  if (o.recordTrace) m._acTrace = [];

  const valSamples = [];
  const teacherSamples = [];
  const noHuman = () => false;
  let guard = 0;
  let ballTick = 0;
  const snaps = []; // v530 lessons: score before every ball, to split runs / wickets by phase
  const phOf = inn => { const tb = Math.max(1, (m.ov || ov) * 6), f = inn.B / tb; return f < 0.3 ? "pp" : f >= 0.8 ? "death" : "mid"; };
  while (m.ph !== "done" && guard++ < 8000) {
    now = Math.max(now + 200, (m.dl || now) + 10);
    const inn = m.inn && m.inn[m.cur];
    if (m.ph === "inn" && m.need === "ball" && inn && inn.st != null && inn.bow != null && !m.ch.bat && !m.ch.bowl) {
      ballTick++;
      if (o.recordVal || o.recordTeacher) {
        const x = AlphaCr.encodeState(M._alphaCrApi, m, inn);
        if (o.recordVal) valSamples.push({ x, batTeam: inn.bat });
        if (o.recordTeacher && (ballTick % (o.teacherStride || 2) === 0)) {
          const tgt = AlphaCr.t20TeacherTargets(M._alphaCrApi, m, inn);
          teacherSamples.push({ x, tgt, batTeam: inn.bat, bowlTeam: inn.bowl });
        }
      }
    }
    const trLen0 = m._acTrace ? m._acTrace.length : 0;
    const innNow = m.inn && m.inn[m.cur];
    if (innNow && m.ph === "inn") {
      const ph = phOf(innNow);
      if (o.recordPhases && m.need === "ball" && innNow.st != null) snaps.push({ k: m.cur, bat: innNow.bat, ph, R: innNow.R, W: innNow.W, B: innNow.B });
      M.step(m, now, noHuman);
      if (m._acTrace) for (let q = trLen0; q < m._acTrace.length; q++) if (!m._acTrace[q].ph) m._acTrace[q].ph = ph;
    } else M.step(m, now, noHuman);
  }
  // per-phase totals for each batting side: { A: { pp:{r,b,w}, mid, death }, B: ... }
  const phases = {};
  if (o.recordPhases) {
    const fin = (m.inn || []).map(inn => ({ R: inn.R, W: inn.W, B: inn.B }));
    for (let q = 0; q < snaps.length; q++) {
      const a = snaps[q], nx = (snaps[q + 1] && snaps[q + 1].k === a.k) ? snaps[q + 1] : fin[a.k];
      if (!nx) continue;
      const T = phases[a.bat] = phases[a.bat] || { pp: { r: 0, b: 0, w: 0 }, mid: { r: 0, b: 0, w: 0 }, death: { r: 0, b: 0, w: 0 } };
      T[a.ph].r += Math.max(0, nx.R - a.R); T[a.ph].w += Math.max(0, nx.W - a.W); T[a.ph].b += Math.max(0, nx.B - a.B);
    }
  }
  const rawW = m.res ? m.res.w : null;
  const win = rawW === "tie" ? "TIE" : rawW;
  return { m, win, valSamples, teacherSamples, trace: m._acTrace || [], phases };
}

/* ---------- Safety Unit Test: Verify Zero Mutation of Live Match Objects ---------- */
function testZeroMutation(W) {
  const squads = randomSquads();
  const xiA = M.bestXI(squads[0]), xiB = M.bestXI(squads[1]);
  let now = 100000;
  const m = M.createMatch("zm_test", "A", "B", 10, 20, xiA, xiB, now, "", squads[0], squads[1], true, 0);
  m.pitch = "bal";
  const noHuman = () => false;
  let g = 0;
  while (m.need !== "ball" && g++ < 80) {
    now = Math.max(now + 200, (m.dl || now) + 10);
    M.step(m, now, noHuman);
  }
  const inn = m.inn[m.cur];
  const snapM = JSON.stringify(m);
  const snapInn = JSON.stringify(inn);

  const rI = AlphaCr.pickIntent(M._alphaCrApi, m, inn, W);
  if (!rI.x.every(Number.isFinite) || !rI.probs.every(Number.isFinite)) throw new Error("CRITICAL: NaN in encodeState or pickIntent!");
  AlphaCr.pickBatZone(M._alphaCrApi, m, inn, W, "off");
  AlphaCr.pickDelivery(M._alphaCrApi, m, inn, W, { lookahead: true });
  AlphaCr.pickFieldFull(M._alphaCrApi, m, inn, W);
  AlphaCr.pickFieldZones(M._alphaCrApi, m, inn, W);
  AlphaCr.pickBowler(M._alphaCrApi, m, inn, W);
  AlphaCr.t20TeacherTargets(M._alphaCrApi, m, inn);

  if (JSON.stringify(m) !== snapM || JSON.stringify(inn) !== snapInn) {
    throw new Error("CRITICAL: AlphaCr mutated live match or innings object!");
  }
  console.log("[PASS] Zero-mutation safety test: live match & innings untouched.");
}

/* ---------- Pure JS Adam Backprop for Value & Policy Heads ---------- */
function trainValueHead(W, dataset, opts) {
  if (!dataset.length) return;
  const V = W.V;
  const epochs = (opts && opts.epochs) || 10;
  const lr = (opts && opts.lr) || 0.003;
  const batchSize = (opts && opts.batchSize) || 128;
  const quiet = !!(opts && opts.quiet);
  const l2 = 1e-4, b1 = 0.9, b2 = 0.999, eps = 1e-8;

  const H1 = V.b1.length, H2 = V.b2.length, D = V.W1[0].length;
  const zMat = (r, c) => Array.from({ length: r }, () => new Float64Array(c));
  const mW1 = zMat(H1, D), vW1 = zMat(H1, D), mb1 = new Float64Array(H1), vb1 = new Float64Array(H1);
  const mW2 = zMat(H2, H1), vW2 = zMat(H2, H1), mb2 = new Float64Array(H2), vb2 = new Float64Array(H2);
  const mW3 = new Float64Array(H2), vW3 = new Float64Array(H2);
  let mb3 = 0, vb3 = 0, stepT = 0;

  const idx = Array.from({ length: dataset.length }, (_, i) => i);
  const split = Math.floor(dataset.length * 0.9);

  for (let ep = 0; ep < epochs; ep++) {
    for (let i = split - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
    }
    for (let start = 0; start < split; start += batchSize) {
      const end = Math.min(split, start + batchSize);
      const bs = end - start;
      stepT++;
      const gW1 = zMat(H1, D), gb1 = new Float64Array(H1);
      const gW2 = zMat(H2, H1), gb2 = new Float64Array(H2);
      const gW3 = new Float64Array(H2);
      let gb3 = 0;

      for (let k = start; k < end; k++) {
        const { x, y } = dataset[idx[k]];
        const h1 = new Float64Array(H1);
        for (let i = 0; i < H1; i++) {
          let a = V.b1[i]; const row = V.W1[i];
          for (let j = 0; j < D; j++) a += row[j] * x[j];
          h1[i] = Math.tanh(a);
        }
        const h2 = new Float64Array(H2);
        for (let i = 0; i < H2; i++) {
          let a = V.b2[i]; const row = V.W2[i];
          for (let j = 0; j < H1; j++) a += row[j] * h1[j];
          h2[i] = Math.tanh(a);
        }
        let z = V.b3;
        for (let i = 0; i < H2; i++) z += V.W3[i] * h2[i];
        const pred = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

        const dz = (pred - y) / bs;
        gb3 += dz;
        const dh2 = new Float64Array(H2);
        for (let i = 0; i < H2; i++) {
          gW3[i] += dz * h2[i];
          dh2[i] = dz * V.W3[i] * (1 - h2[i] * h2[i]);
        }
        const dh1 = new Float64Array(H1);
        for (let i = 0; i < H2; i++) {
          gb2[i] += dh2[i];
          const gwRow = gW2[i], wRow = V.W2[i];
          for (let j = 0; j < H1; j++) {
            gwRow[j] += dh2[i] * h1[j];
            dh1[j] += dh2[i] * wRow[j];
          }
        }
        for (let i = 0; i < H1; i++) {
          const d1 = dh1[i] * (1 - h1[i] * h1[i]);
          gb1[i] += d1;
          const gwRow = gW1[i];
          for (let j = 0; j < D; j++) gwRow[j] += d1 * x[j];
        }
      }

      const bc1 = 1 - Math.pow(b1, stepT), bc2 = 1 - Math.pow(b2, stepT);
      const upd = (p, g, mA, vA, reg) => {
        const gR = g + (reg ? l2 * p : 0);
        const mN = b1 * mA + (1 - b1) * gR;
        const vN = b2 * vA + (1 - b2) * gR * gR;
        return [p - lr * (mN / bc1) / (Math.sqrt(vN / bc2) + eps), mN, vN];
      };
      [V.b3, mb3, vb3] = upd(V.b3, gb3, mb3, vb3, false);
      for (let i = 0; i < H2; i++) {
        [V.W3[i], mW3[i], vW3[i]] = upd(V.W3[i], gW3[i], mW3[i], vW3[i], true);
        [V.b2[i], mb2[i], vb2[i]] = upd(V.b2[i], gb2[i], mb2[i], vb2[i], false);
        for (let j = 0; j < H1; j++) [V.W2[i][j], mW2[i][j], vW2[i][j]] = upd(V.W2[i][j], gW2[i][j], mW2[i][j], vW2[i][j], true);
      }
      for (let i = 0; i < H1; i++) {
        [V.b1[i], mb1[i], vb1[i]] = upd(V.b1[i], gb1[i], mb1[i], vb1[i], false);
        for (let j = 0; j < D; j++) [V.W1[i][j], mW1[i][j], vW1[i][j]] = upd(V.W1[i][j], gW1[i][j], mW1[i][j], vW1[i][j], true);
      }
    }

    if (!quiet && (ep === 0 || ep === epochs - 1 || (ep + 1) % 4 === 0)) {
      let valLoss = 0, valAcc = 0, valN = dataset.length - split;
      for (let k = split; k < dataset.length; k++) {
        const { x, y } = dataset[idx[k]];
        const p = Math.max(1e-6, Math.min(1 - 1e-6, AlphaCr.forwardValue(x, W)));
        valLoss += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
        if ((p >= 0.5 && y >= 0.5) || (p < 0.5 && y < 0.5)) valAcc++;
      }
      console.log(`  Value ep ${ep + 1}/${epochs}: valLoss=${(valLoss / Math.max(1, valN)).toFixed(4)} valAcc=${(100 * valAcc / Math.max(1, valN)).toFixed(1)}%`);
    }
  }
}

function trainPolicyHead(head, dataset, opts) {
  if (!head || !dataset.length) return;
  const epochs = (opts && opts.epochs) || 8;
  const lr = (opts && opts.lr) || 0.004;
  const batchSize = (opts && opts.batchSize) || 128;
  const quiet = !!(opts && opts.quiet);
  const name = (opts && opts.name) || "Policy";
  const l2 = 1e-4, b1 = 0.9, b2 = 0.999, eps = 1e-8;
  const H = head.b1.length, K = head.b2.length, D = head.W1[0].length;

  const zMat = (r, c) => Array.from({ length: r }, () => new Float64Array(c));
  const mW1 = zMat(H, D), vW1 = zMat(H, D), mb1 = new Float64Array(H), vb1 = new Float64Array(H);
  const mW2 = zMat(K, H), vW2 = zMat(K, H), mb2 = new Float64Array(K), vb2 = new Float64Array(K);
  let stepT = 0;

  const idx = Array.from({ length: dataset.length }, (_, i) => i);
  for (let ep = 0; ep < epochs; ep++) {
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
    }
    let totLoss = 0;
    for (let start = 0; start < idx.length; start += batchSize) {
      const end = Math.min(idx.length, start + batchSize);
      const bs = end - start;
      stepT++;
      const gW1 = zMat(H, D), gb1 = new Float64Array(H);
      const gW2 = zMat(K, H), gb2 = new Float64Array(K);

      for (let k = start; k < end; k++) {
        const { x, target, weight } = dataset[idx[k]];
        const wt = (weight || 1) / bs;
        const h1 = new Float64Array(H);
        for (let i = 0; i < H; i++) {
          let a = head.b1[i]; const row = head.W1[i];
          for (let j = 0; j < D; j++) a += row[j] * x[j];
          h1[i] = Math.tanh(a);
        }
        const logits = new Array(K);
        let mx = -1e9;
        for (let i = 0; i < K; i++) {
          let a = head.b2[i]; const row = head.W2[i];
          for (let j = 0; j < H; j++) a += row[j] * h1[j];
          logits[i] = a; if (a > mx) mx = a;
        }
        let s = 0;
        const probs = new Float64Array(K);
        for (let i = 0; i < K; i++) { probs[i] = Math.exp(Math.max(-30, Math.min(30, logits[i] - mx))); s += probs[i]; }
        for (let i = 0; i < K; i++) probs[i] /= (s || 1);

        const dh1 = new Float64Array(H);
        for (let i = 0; i < K; i++) {
          if (target[i] > 0) totLoss -= target[i] * Math.log(Math.max(1e-6, probs[i]));
          const dz = (probs[i] - target[i]) * wt;
          gb2[i] += dz;
          const gwRow = gW2[i], wRow = head.W2[i];
          for (let j = 0; j < H; j++) {
            gwRow[j] += dz * h1[j];
            dh1[j] += dz * wRow[j];
          }
        }
        for (let i = 0; i < H; i++) {
          const d1 = dh1[i] * (1 - h1[i] * h1[i]);
          gb1[i] += d1;
          const gwRow = gW1[i];
          for (let j = 0; j < D; j++) gwRow[j] += d1 * x[j];
        }
      }

      const bc1 = 1 - Math.pow(b1, stepT), bc2 = 1 - Math.pow(b2, stepT);
      const upd = (p, g, mA, vA, reg) => {
        const gR = g + (reg ? l2 * p : 0);
        const mN = b1 * mA + (1 - b1) * gR;
        const vN = b2 * vA + (1 - b2) * gR * gR;
        return [p - lr * (mN / bc1) / (Math.sqrt(vN / bc2) + eps), mN, vN];
      };
      for (let i = 0; i < K; i++) {
        [head.b2[i], mb2[i], vb2[i]] = upd(head.b2[i], gb2[i], mb2[i], vb2[i], false);
        for (let j = 0; j < H; j++) [head.W2[i][j], mW2[i][j], vW2[i][j]] = upd(head.W2[i][j], gW2[i][j], mW2[i][j], vW2[i][j], true);
      }
      for (let i = 0; i < H; i++) {
        [head.b1[i], mb1[i], vb1[i]] = upd(head.b1[i], gb1[i], mb1[i], vb1[i], false);
        for (let j = 0; j < D; j++) [head.W1[i][j], mW1[i][j], vW1[i][j]] = upd(head.W1[i][j], gW1[i][j], mW1[i][j], vW1[i][j], true);
      }
    }
    if (!quiet && (ep === 0 || ep === epochs - 1)) {
      console.log(`  ${name}(${K}) ep ${ep + 1}/${epochs}: xent=${(totLoss / idx.length).toFixed(4)}`);
    }
  }
}

function roundHead(h) {
  if (!h) return null;
  const r2 = m => m.map(row => row.map(v => +v.toFixed(5)));
  const r1 = v => v.map(x => +x.toFixed(5));
  return { W1: r2(h.W1), b1: r1(h.b1), W2: r2(h.W2), b2: r1(h.b2) };
}

function roundWeights(W) {
  const r2 = m => m.map(row => row.map(v => +v.toFixed(5)));
  const r1 = v => v.map(x => +x.toFixed(5));
  return {
    ver: 2, gen: W.gen, games: W.games, inDim: AlphaCr.IN_DIM,
    V: { W1: r2(W.V.W1), b1: r1(W.V.b1), W2: r2(W.V.W2), b2: r1(W.V.b2), W3: r1(W.V.W3), b3: +W.V.b3.toFixed(5) },
    PB: roundHead(W.PB),
    PBZ: roundHead(W.PBZ),
    PW: roundHead(W.PW),
    PWL: roundHead(W.PWL),
    PF: roundHead(W.PF),
    PFZ: roundHead(W.PFZ)
  };
}

function ensureV2(W) {
  if (W && W.ver >= 2 && W.inDim === AlphaCr.IN_DIM && W.PF && W.PFZ && W.PWL && W.PBZ) return JSON.parse(JSON.stringify(W));
  const fresh = AlphaCr.createEmptyWeights(Date.now() & 0xffff);
  if (W && W.gen) fresh.gen = W.gen;
  if (W && W.games) fresh.games = W.games;
  return fresh;
}

/* ---------- Stage 1: Real IPL & T20I Teacher Pre-Training Data ---------- */
function collectTeacherMatches(nMatches, oversPool) {
  const valData = [], batPol = [], batZonePol = [], bowlPol = [], linePol = [], fldPol = [], fldZonePol = [];
  for (let i = 0; i < nMatches; i++) {
    const ov = oversPool[i % oversPool.length];
    const pitch = PITCHES[i % PITCHES.length];
    const g = playMatch({
      ov, pitch,
      recordVal: true,
      recordTeacher: true,
      teacherStride: 2,
      alphaCr: { A: false, B: false }
    });
    if (!g.win) continue;
    for (let k = 0; k < g.valSamples.length; k += 2) {
      const s = g.valSamples[k];
      const y = g.win === "TIE" ? 0.5 : (g.win === s.batTeam ? 1.0 : 0.0);
      valData.push({ x: s.x, y });
    }
    for (const ts of g.teacherSamples) {
      batPol.push({ x: ts.x, target: ts.tgt.batIntent, weight: 1.0 });
      batZonePol.push({ x: ts.x, target: ts.tgt.batZone, weight: 1.0 });
      bowlPol.push({ x: ts.x, target: ts.tgt.bowlDel, weight: 1.0 });
      linePol.push({ x: ts.x, target: ts.tgt.bowlLine, weight: 1.0 });
      fldPol.push({ x: ts.x, target: ts.tgt.fldMacro, weight: 1.0 });
      fldZonePol.push({ x: ts.x, target: ts.tgt.fldZones, weight: 1.0 });
    }
  }
  return { valData, batPol, batZonePol, bowlPol, linePol, fldPol, fldZonePol };
}

/* ---------- Stage 2: Diverse Self-Play (60% W vs W + 40% Sparring vs Rules) ---------- */
function collectSelfPlay(W, nMatches, oversPool, focus) {
  const fw = (kind, ph) => (focus && focus[kind] && ph && focus[kind][ph]) || 1; // v530: train harder where it lost
  const selfVal = [], batPol = [], batZonePol = [], bowlPol = [], linePol = [], fldPol = [], fldZonePol = [];
  for (let i = 0; i < nMatches; i++) {
    const ov = oversPool[i % oversPool.length];
    const pitch = PITCHES[i % PITCHES.length];
    // 60% self-play (W vs W), 40% sparring vs Rules (20% A=W/B=Rules, 20% A=Rules/B=W)
    const mod = i % 5;
    const alphaCr = mod < 3 ? { A: W, B: W } : (mod === 3 ? { A: W, B: false } : { A: false, B: W });
    const g = playMatch({
      ov, pitch, recordVal: true, recordTrace: true, recordTeacher: true, teacherStride: 5, acFast: true,
      alphaCr,
      acOpts: {
        A: { temp: 0.020, lookahead: false },
        B: { temp: 0.020, lookahead: false }
      }
    });
    if (!g.win) continue;
    for (const s of g.valSamples) {
      const y = g.win === "TIE" ? 0.5 : (g.win === s.batTeam ? 1.0 : 0.0);
      selfVal.push({ x: s.x, y });
    }
    for (const tr of g.trace) {
      const won = g.win === tr.team;
      const wt = (won ? 1.30 : 0.72) * fw(tr.t === "bat" || tr.t === "batz" ? "bat" : "bowl", tr.ph);
      if (tr.t === "bat" && tr.probs && tr.x) {
        batPol.push({ x: tr.x, target: tr.probs, weight: wt });
      } else if (tr.t === "bowl" && tr.probs && tr.dels && tr.x) {
        const fullT = new Array(AlphaCr.ALL_DELS.length).fill(0);
        for (let k = 0; k < tr.dels.length; k++) {
          const di = AlphaCr.DEL_IDX[tr.dels[k]];
          if (di != null) fullT[di] = tr.probs[k];
        }
        bowlPol.push({ x: tr.x, target: fullT, weight: wt });
        if (tr.lineProbs && tr.lineProbs.length === AlphaCr.BOWL_LINES.length) {
          linePol.push({ x: tr.x, target: tr.lineProbs, weight: wt });
        }
      } else if (tr.t === "fld" && tr.probs && tr.allowed && tr.x) {
        const fullF = new Array(AlphaCr.FIELDS.length).fill(0);
        for (let k = 0; k < tr.allowed.length; k++) {
          const fi = AlphaCr.FLD_IDX[tr.allowed[k]];
          if (fi != null) fullF[fi] = tr.probs[k];
        }
        fldPol.push({ x: tr.x, target: fullF, weight: wt });
      } else if (tr.t === "fldz" && tr.reg && tr.x) {
        const zi = AlphaCr.FZONE_IDX[tr.reg];
        if (zi != null) {
          const tZ = new Array(AlphaCr.FLD_ZONES.length).fill(0.03);
          tZ[zi] = 0.85;
          fldZonePol.push({ x: tr.x, target: tZ, weight: tr.r >= 6 ? 1.25 : 1.0 });
        }
      } else if (tr.t === "batz" && tr.zone && tr.x) {
        const bi = AlphaCr.BZONE_IDX[tr.zone];
        if (bi != null) {
          const tB = [0.075, 0.075, 0.075];
          tB[bi] = 0.85;
          batZonePol.push({ x: tr.x, target: tB, weight: won ? 1.2 : 0.8 });
        }
      }
    }
    // Add light IPL/T20I teacher anchor samples (~20% weight) to prevent self-play drift
    for (const ts of g.teacherSamples) {
      batPol.push({ x: ts.x, target: ts.tgt.batIntent, weight: 0.35 });
      batZonePol.push({ x: ts.x, target: ts.tgt.batZone, weight: 0.35 });
      bowlPol.push({ x: ts.x, target: ts.tgt.bowlDel, weight: 0.35 });
      linePol.push({ x: ts.x, target: ts.tgt.bowlLine, weight: 0.35 });
      fldPol.push({ x: ts.x, target: ts.tgt.fldMacro, weight: 0.35 });
      fldZonePol.push({ x: ts.x, target: ts.tgt.fldZones, weight: 0.45 });
    }
  }
  return { selfVal, batPol, batZonePol, bowlPol, linePol, fldPol, fldZonePol };
}

/* ---------- Head-to-Head Swapped-Side Benchmark (Cand vs Cur or Rules) ---------- */
function runHeadToHead(candW, baseW, pairs = 40, ov = 10, quiet = false) {
  let c = 0, o = 0, rc = 0, bc = 0, ro = 0, bo = 0, n = 0;
  const z = () => ({ pp: { r: 0, b: 0, w: 0 }, mid: { r: 0, b: 0, w: 0 }, death: { r: 0, b: 0, w: 0 } });
  const les = { candBat: z(), baseBat: z(), intents: { pp: {}, mid: {}, death: {} }, lossesBatFirst: 0, lossesChasing: 0 };
  const addPh = (dst, src) => { if (!src) return; for (const ph of ["pp", "mid", "death"]) for (const k of ["r", "b", "w"]) dst[ph][k] += src[ph][k]; };
  for (let p = 0; p < pairs; p++) {
    const squads = randomSquads();
    const pitch = PITCHES[p % PITCHES.length];
    const g1 = playMatch({
      squads, ov, pitch, acFast: true, recordPhases: true, recordTrace: true,
      alphaCr: { A: candW, B: baseW },
      acOpts: { A: { temp: 0.008, lookahead: false }, B: { temp: 0.008, lookahead: false } }
    });
    const g2 = playMatch({
      squads, ov, pitch, acFast: true, recordPhases: true, recordTrace: true,
      alphaCr: { A: baseW, B: candW },
      acOpts: { A: { temp: 0.008, lookahead: false }, B: { temp: 0.008, lookahead: false } }
    });
    for (const [g, ck, ok] of [[g1, "A", "B"], [g2, "B", "A"]]) {
      n++;
      if (g.win === ck) c++;
      else if (g.win === ok) o++;
      else { c += 0.5; o += 0.5; }
      for (const inn of g.m.inn) {
        if (inn.bat === ck) { rc += inn.R; bc += Math.max(1, inn.B); }
        else { ro += inn.R; bo += Math.max(1, inn.B); }
      }
      addPh(les.candBat, g.phases[ck]); addPh(les.baseBat, g.phases[ok]);
      for (const tr of g.trace) if (tr.t === "bat" && tr.team === ck && tr.pick && tr.ph) les.intents[tr.ph][tr.pick] = (les.intents[tr.ph][tr.pick] || 0) + 1;
      if (g.win === ok) { if (g.m.inn[0] && g.m.inn[0].bat === ck) les.lossesBatFirst++; else les.lossesChasing++; }
    }
  }
  if (!quiet) {
    console.log(`H2H: Cand ${c} - ${o} Base (${n} matches, WR=${(100 * c / Math.max(1, c + o)).toFixed(1)}%)`);
  }
  return { c, o, rc, bc, ro, bo, n, les };
}

/* ---------- Rigorous Swapped-Side A/B Benchmark vs Rules ---------- */
function runBenchmark(W, pairs = 40, ov = 10) {
  console.log(`\n=== SWAPPED-SIDE BENCHMARK: AlphaCr v2.5 vs Rules (${pairs * 2} matches, ${ov} ov) ===`);
  let acWins = 0, ruWins = 0, ties = 0;
  let acRuns = 0, ruRuns = 0, acWkts = 0, ruWkts = 0;
  let acChaseW = 0, acChaseN = 0, ruChaseW = 0, ruChaseN = 0;
  const t0 = Date.now();

  for (let p = 0; p < pairs; p++) {
    const squads = randomSquads();
    const pitch = PITCHES[p % PITCHES.length];
    const g1 = playMatch({
      squads, ov, pitch, acFast: false,
      alphaCr: { A: W, B: false },
      acOpts: { A: { temp: 0.004, lookahead: true } }
    });
    const g2 = playMatch({
      squads, ov, pitch, acFast: false,
      alphaCr: { A: false, B: W },
      acOpts: { B: { temp: 0.004, lookahead: true } }
    });

    for (const [g, acKey, ruKey] of [[g1, "A", "B"], [g2, "B", "A"]]) {
      if (g.win === acKey) acWins++;
      else if (g.win === ruKey) ruWins++;
      else ties++;
      for (const inn of g.m.inn) {
        if (inn.bat === acKey) { acRuns += inn.R; acWkts += inn.W; }
        else { ruRuns += inn.R; ruWkts += inn.W; }
      }
      const chaser = g.m.inn[1] && g.m.inn[1].bat;
      if (chaser === acKey) { acChaseN++; if (g.win === acKey) acChaseW++; }
      else if (chaser === ruKey) { ruChaseN++; if (g.win === ruKey) ruChaseW++; }
    }
  }

  const N = pairs * 2;
  const elapsed = (Date.now() - t0) / 1000;
  const wr = 100 * (acWins + 0.5 * ties) / N;
  console.log(`Result: AlphaCr v2.5 ${acWins} - ${ruWins} Rules (${ties} ties) => Win Rate: ${wr.toFixed(1)}%`);
  console.log(`Avg Score: AlphaCr ${(acRuns / N).toFixed(1)}/${(acWkts / N).toFixed(2)} vs Rules ${(ruRuns / N).toFixed(1)}/${(ruWkts / N).toFixed(2)}`);
  console.log(`Chase Success: AlphaCr ${acChaseW}/${acChaseN} (${(100 * acChaseW / Math.max(1, acChaseN)).toFixed(1)}%) vs Rules ${ruChaseW}/${ruChaseN} (${(100 * ruChaseW / Math.max(1, ruChaseN)).toFixed(1)}%)`);
  console.log(`Speed: ${elapsed.toFixed(1)}s for ${N} matches (${(elapsed * 1000 / N).toFixed(1)} ms/match)`);
  return { acWins, ruWins, ties, wr, acRuns: acRuns / N, ruRuns: ruRuns / N };
}

/* ---------- Main Multi-Generation Teacher + Self-Play & Idle Server Child Modes ---------- */
function main() {
  const args = process.argv.slice(2);
  const oversPool = [5, 10, 10, 20];

  // Server idle child mode 1: train 1 new candidate from AC_CUR -> AC_OUT
  if (args[0] === "train") {
    const curFile = process.env.AC_CUR || WEIGHTS_FILE;
    const outFile = process.env.AC_OUT || path.join(require("os").tmpdir(), "ac_cand.json");
    const nMatches = Math.max(20, +(process.env.AC_MATCHES || 100));
    let curW = null;
    try { curW = JSON.parse(fs.readFileSync(curFile, "utf8")); } catch (e) {}
    const cand = ensureV2(curW);
    // v530: read last runs' lessons; weak phases get heavier training weight and more practice matches
    let focus = null, pool = oversPool;
    try {
      const L = JSON.parse(fs.readFileSync(process.env.AC_LESSONS || path.join(__dirname, "lessons.json"), "utf8"));
      if (L && L.focus) { focus = L.focus; const d = (focus.bat && focus.bat.death > 1.15) || (focus.bowl && focus.bowl.death > 1.15); const pp = (focus.bat && focus.bat.pp > 1.15) || (focus.bowl && focus.bowl.pp > 1.15);
        pool = d ? [5, 5, 10, 10, 20] : pp ? [10, 10, 20, 20, 5] : oversPool; // short games = more death overs; long games = more powerplay+middle
        console.log("LESSONS focus " + JSON.stringify(focus) + " overs " + pool.join(",")); }
    } catch (e) {}
    const sp = collectSelfPlay(cand, nMatches, pool, focus);
    const sSub = sp.selfVal.filter((_, i) => i % 2 === 0);
    trainValueHead(cand, sSub, { epochs: 5, lr: 0.0020, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PB, sp.batPol, { epochs: 5, lr: 0.0035, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PBZ, sp.batZonePol, { epochs: 5, lr: 0.0035, batchSize: 128, quiet: true });
    trainPolicyHead(cand.PW, sp.bowlPol, { epochs: 5, lr: 0.0035, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PWL, sp.linePol, { epochs: 5, lr: 0.0035, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PF, sp.fldPol, { epochs: 5, lr: 0.0035, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PFZ, sp.fldZonePol, { epochs: 5, lr: 0.0035, batchSize: 128, quiet: true });
    cand.games = (cand.games || 0) + nMatches;
    const clean = roundWeights(cand);
    fs.writeFileSync(outFile, JSON.stringify(clean));
    console.log("ACCAND " + JSON.stringify({ file: outFile, games: clean.games, val: sSub.length, bat: sp.batPol.length, bowl: sp.bowlPol.length, fld: sp.fldPol.length, fldz: sp.fldZonePol.length }));
    return;
  }

  // Server idle child mode 2: swapped-side A/B bench AC_CAND vs AC_CUR
  if (args[0] === "bench") {
    const n = Math.max(10, +(args[1] || 24));
    const ov = Math.max(5, +(args[2] || 10));
    const curW = JSON.parse(fs.readFileSync(process.env.AC_CUR, "utf8"));
    const candW = JSON.parse(fs.readFileSync(process.env.AC_CAND, "utf8"));
    const res = runHeadToHead(candW, curW, Math.max(5, Math.floor(n / 2)), ov, true);
    console.log("ACAB " + JSON.stringify(res));
    return;
  }

  if (args.includes("--bench")) {
    const nIdx = args.indexOf("--bench");
    const total = +(args[nIdx + 1]) || 60;
    const W = JSON.parse(fs.readFileSync(WEIGHTS_FILE, "utf8"));
    testZeroMutation(W);
    runBenchmark(W, Math.floor(total / 2), 10);
    return;
  }

  let W = AlphaCr.createEmptyWeights(20260527);
  testZeroMutation(W);

  // STAGE 1: Real IPL & International T20 Teacher Pre-Training (1,240 multi-format matches)
  const nTeacher = 260;
  console.log(`\n=== STAGE 1: IPL & T20I Teacher Pre-Training (${nTeacher} multi-format 5/10/20-over matches across all 6 pitches) ===`);
  const tS1 = Date.now();
  const td = collectTeacherMatches(nTeacher, oversPool);
  console.log(`Collected in ${((Date.now() - tS1) / 1000).toFixed(1)}s: val=${td.valData.length}, teacherStates=${td.batPol.length}`);
  trainValueHead(W, td.valData, { epochs: 7, lr: 0.0042, batchSize: 512 });
  trainPolicyHead(W.PB, td.batPol, { epochs: 5, lr: 0.005, batchSize: 512, name: "PB(intent)" });
  trainPolicyHead(W.PBZ, td.batZonePol, { epochs: 5, lr: 0.005, batchSize: 512, name: "PBZ(batZone)" });
  trainPolicyHead(W.PW, td.bowlPol, { epochs: 5, lr: 0.005, batchSize: 512, name: "PW(del)" });
  trainPolicyHead(W.PWL, td.linePol, { epochs: 5, lr: 0.005, batchSize: 512, name: "PWL(line)" });
  trainPolicyHead(W.PF, td.fldPol, { epochs: 5, lr: 0.005, batchSize: 512, name: "PF(field)" });
  trainPolicyHead(W.PFZ, td.fldZonePol, { epochs: 5, lr: 0.005, batchSize: 512, name: "PFZ(fldZone)" });
  W.gen = 5;
  W.games = 590 + nTeacher;

  // STAGE 2: Diverse Self-Play + Sparring Refinement (2 generations x 140 = 280 matches -> 1,520 total!)
  for (let gen = 1; gen <= 2; gen++) {
    const nSelf = 50;
    console.log(`\n=== STAGE 2 (Gen ${gen}/2): Diverse Self-Play + Sparring (${nSelf} matches: 60% self-play + 40% vs Rules) ===`);
    const t0 = Date.now();
    const sp = collectSelfPlay(W, nSelf, oversPool);
    console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s: val=${sp.selfVal.length}, bat=${sp.batPol.length}, batZ=${sp.batZonePol.length}, bowl=${sp.bowlPol.length}, line=${sp.linePol.length}, fld=${sp.fldPol.length}, fldZ=${sp.fldZonePol.length}.`);

    const sSub = sp.selfVal.filter((_, i) => i % 2 === 0);
    const replay = td.valData.slice(-Math.min(td.valData.length, Math.floor(sSub.length * 0.7))).concat(sSub);
    trainValueHead(W, replay, { epochs: 5, lr: 0.0025, batchSize: 512 });
    trainPolicyHead(W.PB, sp.batPol, { epochs: 4, lr: 0.004, batchSize: 512, name: "PB(intent)" });
    trainPolicyHead(W.PBZ, sp.batZonePol, { epochs: 4, lr: 0.004, batchSize: 256, name: "PBZ(batZone)" });
    trainPolicyHead(W.PW, sp.bowlPol, { epochs: 4, lr: 0.004, batchSize: 512, name: "PW(del)" });
    trainPolicyHead(W.PWL, sp.linePol, { epochs: 4, lr: 0.004, batchSize: 512, name: "PWL(line)" });
    trainPolicyHead(W.PF, sp.fldPol, { epochs: 4, lr: 0.004, batchSize: 512, name: "PF(field)" });
    trainPolicyHead(W.PFZ, sp.fldZonePol, { epochs: 4, lr: 0.004, batchSize: 256, name: "PFZ(fldZone)" });

    W.gen = 5 + gen;
    W.games += nSelf;
  }

  W.gen = 6; // Supersedes Gen 4 in MongoDB hot-reload & unlocks live AlphaCr batting
  const cleanW = roundWeights(W);
  fs.writeFileSync(WEIGHTS_FILE, JSON.stringify(cleanW));
  try { fs.writeFileSync(path.join(__dirname, "public", "alphacr_w.json"), JSON.stringify(cleanW)); } catch (e) {}
  console.log(`\nSaved AlphaCr v2.5 weights to ${WEIGHTS_FILE} (${(fs.statSync(WEIGHTS_FILE).size / 1024).toFixed(1)} KB, gen=${cleanW.gen}, games=${cleanW.games}).`);

  // Final 60-match swapped-side benchmark against rules
  runBenchmark(cleanW, 20, 10);
}

main();
