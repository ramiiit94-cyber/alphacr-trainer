"use strict";
/* ============================================================================
   ALPHACR_TRAIN.JS — AlphaCr v3.0 Grandmaster Trainer
   ----------------------------------------------------------------------------
   Upgrades over v2.5 (100% backward-compatible with ver:2 inDim:42 weights):
     1. Search-Guided Self-Play (50% 2-ball Expectimax lookahead during training
        so policy heads distill stronger search policies pi_search).
     2. TD(lambda = 0.72) Value Targets using frozen reference V(s), slashing
        early-over variance while preserving terminal match accuracy.
     3. Advantage-Weighted Regression (AWR) Policy Targets weighted by per-ball
        TD advantage A_t = G_t - V(s_t) (flipped for bowling/fielding).
     4. Persistent Gzipped Rolling Replay Buffer (replay_buf.json.gz) mixing
        50% fresh + 50% historical replay to eliminate catastrophic forgetting.
     5. PFSP League Opponents (40% Self-Play + 35% Champion/Hall-of-Fame +
        25% Rules Sparring) to prevent rock-paper-scissors cycling.
     6. Decoupled AdamW + Cosine LR Annealing + L2 Gradient Norm Clipping.
     7. Multi-Core worker_threads Parallel Self-Play & Parallel A/B Benchmarks.

   CLI Modes:
     node alphacr_train.js train             # Train candidate AC_CUR -> AC_OUT
     node alphacr_train.js bench 80 10       # Swapped-side A/B AC_CAND vs AC_CUR
     node alphacr_train.js rules-bench 40 10 # Swapped-side AC_CAND vs Rules
     node alphacr_train.js --bench 80        # Benchmark saved alphacr_w.json vs Rules
   ============================================================================ */

const fs = require("fs");
const path = require("path");
const os = require("os");
const zlib = require("zlib");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");

const { P, NREAL: _NR } = require("./public/data.js");
const M = require("./match.js");
const AlphaCr = require("./alphacr.js");

const NREAL = _NR || P.length;
const WEIGHTS_FILE = path.join(__dirname, "alphacr_w.json");
const PITCHES = ["bal", "flat", "green", "dry", "red", "slow"];
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const q3 = v => Math.round(v * 1000) / 1000;
const qArr = a => a.map(q3);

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
  const m = M.createMatch(
    "ac_" + Math.random().toString(36).slice(2, 7),
    "A", "B", ov, 20, xiA, xiB, now, "", squads[0], squads[1], true, 0
  );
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
  const snaps = [];
  const phOf = inn => {
    const tb = Math.max(1, (m.ov || ov) * 6);
    const f = inn.B / tb;
    return f < 0.3 ? "pp" : f >= 0.8 ? "death" : "mid";
  };

  while (m.ph !== "done" && guard++ < 8000) {
    now = Math.max(now + 200, (m.dl || now) + 10);
    const inn = m.inn && m.inn[m.cur];
    if (m.ph === "inn" && m.need === "ball" && inn && inn.st != null && inn.bow != null && !m.ch.bat && !m.ch.bowl) {
      ballTick++;
      if (o.recordVal || o.recordTeacher) {
        const x = AlphaCr.encodeState(M._alphaCrApi, m, inn);
        if (o.recordVal) valSamples.push({ x, batTeam: inn.bat, innIdx: m.cur, ballTick });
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
      if (o.recordPhases && m.need === "ball" && innNow.st != null) {
        snaps.push({ k: m.cur, bat: innNow.bat, ph, R: innNow.R, W: innNow.W, B: innNow.B });
      }
      M.step(m, now, noHuman);
      if (m._acTrace) {
        for (let q = trLen0; q < m._acTrace.length; q++) {
          if (!m._acTrace[q].ph) m._acTrace[q].ph = ph;
          if (m._acTrace[q].ballTick == null) m._acTrace[q].ballTick = ballTick;
          if (m._acTrace[q].innIdx == null) m._acTrace[q].innIdx = m.cur;
        }
      }
    } else {
      M.step(m, now, noHuman);
    }
  }

  const phases = {};
  if (o.recordPhases) {
    const fin = (m.inn || []).map(inn => ({ R: inn.R, W: inn.W, B: inn.B }));
    for (let q = 0; q < snaps.length; q++) {
      const a = snaps[q], nx = (snaps[q + 1] && snaps[q + 1].k === a.k) ? snaps[q + 1] : fin[a.k];
      if (!nx) continue;
      const T = phases[a.bat] = phases[a.bat] || {
        pp: { r: 0, b: 0, w: 0 }, mid: { r: 0, b: 0, w: 0 }, death: { r: 0, b: 0, w: 0 }
      };
      T[a.ph].r += Math.max(0, nx.R - a.R);
      T[a.ph].w += Math.max(0, nx.W - a.W);
      T[a.ph].b += Math.max(0, nx.B - a.B);
    }
  }
  const rawW = m.res ? m.res.w : null;
  const win = rawW === "tie" ? "TIE" : rawW;
  return { m, win, valSamples, teacherSamples, trace: m._acTrace || [], phases };
}

/* ---------- TD(lambda) Return & Per-Ball Advantage Computation ---------- */
function computeTdReturns(valSamples, win, refW, lambda = 0.72) {
  const byInn = new Map();
  for (const s of valSamples) {
    if (!byInn.has(s.innIdx)) byInn.set(s.innIdx, []);
    byInn.get(s.innIdx).push(s);
  }
  const tdVal = [];
  const advByKey = new Map(); // `${innIdx}:${ballTick}` -> { advBat, G, v }
  for (const [innIdx, arr] of byInn.entries()) {
    const n = arr.length;
    if (!n) continue;
    const batTeam = arr[0].batTeam;
    const yTerm = win === "TIE" ? 0.5 : (win === batTeam ? 1.0 : 0.0);
    const vPred = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      vPred[i] = refW ? clamp(AlphaCr.forwardValue(arr[i].x, refW), 0.02, 0.98) : 0.5;
    }
    let G = yTerm;
    const returns = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      if (i === n - 1) {
        G = yTerm;
      } else {
        G = (1 - lambda) * vPred[i + 1] + lambda * G;
      }
      returns[i] = clamp(G, 0.01, 0.99);
      advByKey.set(`${innIdx}:${arr[i].ballTick}`, {
        batTeam,
        advBat: returns[i] - vPred[i],
        G: returns[i],
        v: vPred[i]
      });
    }
    for (let i = 0; i < n; i++) {
      tdVal.push({ x: qArr(arr[i].x), y: q3(returns[i]) });
    }
  }
  return { tdVal, advByKey };
}

/* ---------- Worker Chunk: Collect Self-Play Samples ---------- */
function collectSelfPlayChunk(W, refW, hofWeights, nMatches, oversPool, focus, searchFrac, offsetIdx) {
  const fw = (kind, ph) => (focus && focus[kind] && ph && focus[kind][ph]) || 1;
  const selfVal = [], batPol = [], batZonePol = [], bowlPol = [], linePol = [], fldPol = [], fldZonePol = [];
  const poolOps = hofWeights && hofWeights.length ? hofWeights : (refW ? [refW] : []);

  for (let i = 0; i < nMatches; i++) {
    const gi = offsetIdx + i;
    const ov = oversPool[gi % oversPool.length];
    const pitch = PITCHES[gi % PITCHES.length];

    // PFSP League: 40% self-play (W vs W), 35% vs Champion/HoF, 25% vs Rules
    const slot = gi % 20;
    let alphaCr;
    let trainTeams;
    if (slot < 8) {
      alphaCr = { A: W, B: W };
      trainTeams = { A: true, B: true };
    } else if (slot < 15 && poolOps.length > 0) {
      const opp = poolOps[gi % poolOps.length];
      const candIsA = (slot % 2 === 0);
      alphaCr = candIsA ? { A: W, B: opp } : { A: opp, B: W };
      trainTeams = candIsA ? { A: true, B: false } : { A: false, B: true };
    } else {
      const candIsA = (slot % 2 === 0);
      alphaCr = candIsA ? { A: W, B: false } : { A: false, B: W };
      trainTeams = candIsA ? { A: true, B: false } : { A: false, B: true };
    }

    // Search-Guided Self-Play: enable 2-ball Expectimax lookahead on searchFrac of games
    const useSearch = ((gi % 100) / 100) < searchFrac;
    const temp = useSearch ? 0.014 : 0.022;
    const g = playMatch({
      ov, pitch,
      recordVal: true,
      recordTrace: true,
      recordTeacher: true,
      teacherStride: 6,
      acFast: !useSearch,
      alphaCr,
      acOpts: {
        A: { temp, lookahead: useSearch },
        B: { temp, lookahead: useSearch }
      }
    });
    if (!g.win) continue;

    // TD(lambda) Value Targets + per-ball TD Advantage
    const { tdVal, advByKey } = computeTdReturns(g.valSamples, g.win, refW || W, 0.72);
    for (let k = 0; k < tdVal.length; k += 2) selfVal.push(tdVal[k]);

    // Advantage-Weighted Regression (AWR) policy samples
    for (const tr of g.trace) {
      if (!tr.x || !trainTeams[tr.team]) continue;
      const isBat = (tr.t === "bat" || tr.t === "batz");
      const info = advByKey.get(`${tr.innIdx}:${tr.ballTick}`);
      const won = g.win === tr.team;
      let awrWt;
      if (info) {
        // Positive advantage for batting team = +advBat; for bowling/fielding team = -advBat
        const adv = (tr.team === info.batTeam) ? info.advBat : -info.advBat;
        const outcomeNudge = won ? 1.08 : 0.92;
        awrWt = clamp(Math.exp(2.0 * adv) * outcomeNudge, 0.35, 2.25);
      } else {
        awrWt = won ? 1.25 : 0.75;
      }
      // Give slightly higher weight to search-guided policies (true AlphaZero distillation)
      const searchBoost = useSearch ? 1.20 : 0.90;
      const wt = q3(awrWt * searchBoost * fw(isBat ? "bat" : "bowl", tr.ph));
      const xq = qArr(tr.x);

      if (tr.t === "bat" && tr.probs) {
        batPol.push({ x: xq, target: qArr(tr.probs), weight: wt });
      } else if (tr.t === "bowl" && tr.probs && tr.dels) {
        const fullT = new Array(AlphaCr.ALL_DELS.length).fill(0);
        for (let k = 0; k < tr.dels.length; k++) {
          const di = AlphaCr.DEL_IDX[tr.dels[k]];
          if (di != null) fullT[di] = tr.probs[k];
        }
        bowlPol.push({ x: xq, target: qArr(fullT), weight: wt });
        if (tr.lineProbs && tr.lineProbs.length === AlphaCr.BOWL_LINES.length) {
          linePol.push({ x: xq, target: qArr(tr.lineProbs), weight: wt });
        }
      } else if (tr.t === "fld" && tr.probs && tr.allowed) {
        const fullF = new Array(AlphaCr.FIELDS.length).fill(0);
        for (let k = 0; k < tr.allowed.length; k++) {
          const fi = AlphaCr.FLD_IDX[tr.allowed[k]];
          if (fi != null) fullF[fi] = tr.probs[k];
        }
        fldPol.push({ x: xq, target: qArr(fullF), weight: wt });
      } else if (tr.t === "fldz" && tr.reg) {
        const zi = AlphaCr.FZONE_IDX[tr.reg];
        if (zi != null) {
          const tZ = new Array(AlphaCr.FLD_ZONES.length).fill(0.03);
          tZ[zi] = 0.85;
          fldZonePol.push({ x: xq, target: tZ, weight: q3((tr.r >= 6 ? 1.25 : 1.0) * fw("bowl", tr.ph)) });
        }
      } else if (tr.t === "batz" && tr.zone) {
        const bi = AlphaCr.BZONE_IDX[tr.zone];
        if (bi != null) {
          const tB = [0.075, 0.075, 0.075];
          tB[bi] = 0.85;
          batZonePol.push({ x: xq, target: tB, weight: q3(awrWt * fw("bat", tr.ph)) });
        }
      }
    }

    // Light T20I teacher anchor (low weight 0.18 so search-guided self-play can surpass rules!)
    for (const ts of g.teacherSamples) {
      const xq = qArr(ts.x);
      batPol.push({ x: xq, target: qArr(ts.tgt.batIntent), weight: 0.18 });
      batZonePol.push({ x: xq, target: qArr(ts.tgt.batZone), weight: 0.18 });
      bowlPol.push({ x: xq, target: qArr(ts.tgt.bowlDel), weight: 0.18 });
      linePol.push({ x: xq, target: qArr(ts.tgt.bowlLine), weight: 0.18 });
      fldPol.push({ x: xq, target: qArr(ts.tgt.fldMacro), weight: 0.18 });
      fldZonePol.push({ x: xq, target: qArr(ts.tgt.fldZones), weight: 0.22 });
    }
  }
  return { selfVal, batPol, batZonePol, bowlPol, linePol, fldPol, fldZonePol };
}

/* ---------- Worker Chunk: Swapped-Side Head-to-Head Benchmark ---------- */
function runHeadToHeadChunk(candW, baseW, pairs, ov, offsetIdx) {
  let c = 0, o = 0, rc = 0, bc = 0, ro = 0, bo = 0, n = 0;
  const z = () => ({ pp: { r: 0, b: 0, w: 0 }, mid: { r: 0, b: 0, w: 0 }, death: { r: 0, b: 0, w: 0 } });
  const les = { candBat: z(), baseBat: z(), intents: { pp: {}, mid: {}, death: {} }, lossesBatFirst: 0, lossesChasing: 0 };
  const addPh = (dst, src) => {
    if (!src) return;
    for (const ph of ["pp", "mid", "death"]) for (const k of ["r", "b", "w"]) dst[ph][k] += src[ph][k];
  };

  for (let p = 0; p < pairs; p++) {
    const squads = randomSquads();
    const pitch = PITCHES[(offsetIdx + p) % PITCHES.length];
    const g1 = playMatch({
      squads, ov, pitch, acFast: true, recordPhases: true, recordTrace: true,
      alphaCr: { A: candW, B: baseW },
      acOpts: { A: { temp: 0.006, lookahead: false }, B: { temp: 0.006, lookahead: false } }
    });
    const g2 = playMatch({
      squads, ov, pitch, acFast: true, recordPhases: true, recordTrace: true,
      alphaCr: { A: baseW, B: candW },
      acOpts: { A: { temp: 0.006, lookahead: false }, B: { temp: 0.006, lookahead: false } }
    });
    for (const [g, ck, ok] of [[g1, "A", "B"], [g2, "B", "A"]]) {
      n++;
      if (g.win === ck) c++;
      else if (g.win === ok) o++;
      else { c += 0.5; o += 0.5; }
      for (const inn of g.m.inn) {
        if (inn.bat === ck) { rc += inn.R; bc += Math.max(1, inn.B); }
        else if (inn.bat === ok) { ro += inn.R; bo += Math.max(1, inn.B); }
      }
      addPh(les.candBat, g.phases[ck]);
      addPh(les.baseBat, g.phases[ok]);
      if (g.win === ok) {
        if (g.m.inn[0] && g.m.inn[0].bat === ck) les.lossesBatFirst++;
        else les.lossesChasing++;
      }
      for (const tr of g.trace) {
        if (tr.t === "bat" && tr.team === ck && tr.ph && tr.pick) {
          les.intents[tr.ph][tr.pick] = (les.intents[tr.ph][tr.pick] || 0) + 1;
        }
      }
    }
  }
  return { c, o, rc, bc, ro, bo, n, les };
}

/* ---------- Worker Thread Entrypoint ---------- */
if (!isMainThread) {
  const d = workerData;
  if (d.mode === "selfplay") {
    const res = collectSelfPlayChunk(d.W, d.refW, d.hofWeights, d.nMatches, d.oversPool, d.focus, d.searchFrac, d.offsetIdx);
    parentPort.postMessage(res);
  } else if (d.mode === "bench") {
    const res = runHeadToHeadChunk(d.candW, d.baseW, d.pairs, d.ov, d.offsetIdx);
    parentPort.postMessage(res);
  }
  return;
}

/* ---------- Parallel Worker Pool Runner ---------- */
function getWorkerCount(maxTasks) {
  const envW = parseInt(process.env.AC_WORKERS || "0", 10);
  const autoW = Math.min(4, Math.max(1, os.cpus().length));
  const w = envW > 0 ? Math.min(8, envW) : autoW;
  return Math.max(1, Math.min(w, maxTasks));
}

function runWorkers(jobs) {
  if (jobs.length <= 1) {
    const d = jobs[0];
    if (d.mode === "selfplay") return Promise.resolve([collectSelfPlayChunk(d.W, d.refW, d.hofWeights, d.nMatches, d.oversPool, d.focus, d.searchFrac, d.offsetIdx)]);
    return Promise.resolve([runHeadToHeadChunk(d.candW, d.baseW, d.pairs, d.ov, d.offsetIdx)]);
  }
  return Promise.all(jobs.map(job => new Promise((resolve, reject) => {
    const w = new Worker(__filename, { workerData: job });
    w.on("message", resolve);
    w.on("error", reject);
    w.on("exit", code => { if (code !== 0) reject(new Error(`Worker exited with code ${code}`)); });
  })));
}

async function collectSelfPlayParallel(W, refW, hofWeights, nMatches, oversPool, focus, searchFrac) {
  const nW = getWorkerCount(Math.ceil(nMatches / 4));
  const jobs = [];
  let rem = nMatches, off = 0;
  for (let i = 0; i < nW; i++) {
    const chunk = Math.ceil(rem / (nW - i));
    if (chunk <= 0) break;
    jobs.push({ mode: "selfplay", W, refW, hofWeights, nMatches: chunk, oversPool, focus, searchFrac, offsetIdx: off });
    off += chunk; rem -= chunk;
  }
  const parts = await runWorkers(jobs);
  const merged = { selfVal: [], batPol: [], batZonePol: [], bowlPol: [], linePol: [], fldPol: [], fldZonePol: [] };
  for (const p of parts) {
    for (const k of Object.keys(merged)) merged[k].push(...p[k]);
  }
  return merged;
}

async function runHeadToHeadParallel(candW, baseW, pairs, ov) {
  const nW = getWorkerCount(pairs);
  const jobs = [];
  let rem = pairs, off = 0;
  for (let i = 0; i < nW; i++) {
    const chunk = Math.ceil(rem / (nW - i));
    if (chunk <= 0) break;
    jobs.push({ mode: "bench", candW, baseW, pairs: chunk, ov, offsetIdx: off });
    off += chunk; rem -= chunk;
  }
  const parts = await runWorkers(jobs);
  const z = () => ({ pp: { r: 0, b: 0, w: 0 }, mid: { r: 0, b: 0, w: 0 }, death: { r: 0, b: 0, w: 0 } });
  const tot = {
    c: 0, o: 0, rc: 0, bc: 0, ro: 0, bo: 0, n: 0,
    les: { candBat: z(), baseBat: z(), intents: { pp: {}, mid: {}, death: {} }, lossesBatFirst: 0, lossesChasing: 0 }
  };
  for (const r of parts) {
    for (const k of ["c", "o", "rc", "bc", "ro", "bo", "n"]) tot[k] += r[k];
    for (const side of ["candBat", "baseBat"]) {
      for (const ph of ["pp", "mid", "death"]) {
        for (const k of ["r", "b", "w"]) tot.les[side][ph][k] += r.les[side][ph][k];
      }
    }
    for (const ph of ["pp", "mid", "death"]) {
      for (const it in r.les.intents[ph]) {
        tot.les.intents[ph][it] = (tot.les.intents[ph][it] || 0) + r.les.intents[ph][it];
      }
    }
    tot.les.lossesBatFirst += r.les.lossesBatFirst;
    tot.les.lossesChasing += r.les.lossesChasing;
  }
  tot.win = tot.c / Math.max(1, tot.c + tot.o);
  return tot;
}

/* ---------- Persistent Compressed Replay Buffer ---------- */
const REPLAY_CAPS = {
  selfVal: 55000,
  batPol: 35000,
  batZonePol: 22000,
  bowlPol: 35000,
  linePol: 35000,
  fldPol: 25000,
  fldZonePol: 22000
};

function loadReplayBuffer(filePath) {
  const empty = { selfVal: [], batPol: [], batZonePol: [], bowlPol: [], linePol: [], fldPol: [], fldZonePol: [] };
  if (!filePath || !fs.existsSync(filePath)) return empty;
  try {
    const raw = fs.readFileSync(filePath);
    const json = filePath.endsWith(".gz") ? zlib.gunzipSync(raw).toString("utf8") : raw.toString("utf8");
    const parsed = JSON.parse(json);
    for (const k of Object.keys(empty)) {
      if (Array.isArray(parsed[k])) empty[k] = parsed[k];
    }
  } catch (e) {
    console.warn("Replay buffer load skipped:", e.message);
  }
  return empty;
}

function saveReplayBuffer(filePath, buf) {
  if (!filePath) return;
  try {
    const trimmed = {};
    for (const k of Object.keys(REPLAY_CAPS)) {
      const arr = buf[k] || [];
      const cap = REPLAY_CAPS[k];
      trimmed[k] = arr.length > cap ? arr.slice(arr.length - cap) : arr;
    }
    const json = JSON.stringify(trimmed);
    const out = filePath.endsWith(".gz") ? zlib.gzipSync(json, { level: 6 }) : json;
    fs.writeFileSync(filePath, out);
  } catch (e) {
    console.warn("Replay buffer save failed:", e.message);
  }
}

function mixWithReplay(fresh, replayArr, replayRatio = 1.0) {
  if (!replayArr || !replayArr.length) return fresh;
  const take = Math.min(replayArr.length, Math.floor(fresh.length * replayRatio));
  if (take <= 0) return fresh;
  const out = fresh.slice();
  const n = replayArr.length;
  for (let i = 0; i < take; i++) {
    out.push(replayArr[Math.floor(Math.random() * n)]);
  }
  return out;
}

/* ---------- Safety Unit Test: Verify Zero Mutation of Live Match Objects ---------- */
function testZeroMutation(W) {
  const squads = randomSquads();
  const xiA = M.bestXI(squads[0]), xiB = M.bestXI(squads[1]);
  let now = 100000;
  const m = M.createMatch("zm_test", "A", "B", 10, 20, xiA, xiB, now, "", squads[0], squads[1], true, 0);
  m.pitch = "bal"; m.lvl = "legend"; m.alphaCr = { A: W, B: W };
  for (let i = 0; i < 60 && m.ph !== "done"; i++) {
    now = Math.max(now + 200, (m.dl || now) + 10);
    M.step(m, now, () => false);
    if (m.ph === "inn" && m.need === "ball" && m.inn[m.cur].st != null && m.inn[m.cur].bow != null) break;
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

/* ---------- AdamW + Cosine LR Annealing + Global Gradient Norm Clipping ---------- */
function cosineLr(baseLr, step, totalSteps) {
  const minLr = baseLr * 0.15;
  const prog = Math.min(1, step / Math.max(1, totalSteps));
  return minLr + 0.5 * (baseLr - minLr) * (1 + Math.cos(Math.PI * prog));
}

function trainValueHead(W, dataset, opts) {
  if (!dataset.length) return;
  const V = W.V;
  const epochs = (opts && opts.epochs) || 8;
  const baseLr = (opts && opts.lr) || 0.0022;
  const batchSize = (opts && opts.batchSize) || 256;
  const quiet = !!(opts && opts.quiet);
  const wd = 1.5e-4, b1 = 0.9, b2 = 0.999, eps = 1e-8, clipNorm = 1.0;

  const H1 = V.b1.length, H2 = V.b2.length, D = V.W1[0].length;
  const zMat = (r, c) => Array.from({ length: r }, () => new Float64Array(c));
  const mW1 = zMat(H1, D), vW1 = zMat(H1, D), mb1 = new Float64Array(H1), vb1 = new Float64Array(H1);
  const mW2 = zMat(H2, H1), vW2 = zMat(H2, H1), mb2 = new Float64Array(H2), vb2 = new Float64Array(H2);
  const mW3 = new Float64Array(H2), vW3 = new Float64Array(H2);
  let mb3 = 0, vb3 = 0, stepT = 0;

  const idx = Array.from({ length: dataset.length }, (_, i) => i);
  const split = Math.floor(dataset.length * 0.9);
  const totalSteps = epochs * Math.max(1, Math.ceil(split / batchSize));

  for (let ep = 0; ep < epochs; ep++) {
    for (let i = split - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
    }
    for (let start = 0; start < split; start += batchSize) {
      const end = Math.min(split, start + batchSize);
      const bs = end - start;
      stepT++;
      const lr = cosineLr(baseLr, stepT, totalSteps);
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

      // Global L2 gradient norm clipping
      let normSq = gb3 * gb3;
      for (let i = 0; i < H2; i++) {
        normSq += gW3[i] * gW3[i] + gb2[i] * gb2[i];
        for (let j = 0; j < H1; j++) normSq += gW2[i][j] * gW2[i][j];
      }
      for (let i = 0; i < H1; i++) {
        normSq += gb1[i] * gb1[i];
        for (let j = 0; j < D; j++) normSq += gW1[i][j] * gW1[i][j];
      }
      const gScale = normSq > clipNorm * clipNorm ? (clipNorm / Math.sqrt(normSq)) : 1.0;

      const bc1 = 1 - Math.pow(b1, stepT), bc2 = 1 - Math.pow(b2, stepT);
      const upd = (p, g, mA, vA, reg) => {
        const gc = g * gScale;
        const mN = b1 * mA + (1 - b1) * gc;
        const vN = b2 * vA + (1 - b2) * gc * gc;
        const pDec = reg ? p * (1 - lr * wd) : p;
        return [pDec - lr * (mN / bc1) / (Math.sqrt(vN / bc2) + eps), mN, vN];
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

    if (!quiet && (ep === 0 || ep === epochs - 1)) {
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
  const epochs = (opts && opts.epochs) || 6;
  const baseLr = (opts && opts.lr) || 0.0032;
  const batchSize = (opts && opts.batchSize) || 256;
  const quiet = !!(opts && opts.quiet);
  const name = (opts && opts.name) || "Policy";
  const wd = 1.5e-4, b1 = 0.9, b2 = 0.999, eps = 1e-8, clipNorm = 1.0;
  const H = head.b1.length, K = head.b2.length, D = head.W1[0].length;

  const zMat = (r, c) => Array.from({ length: r }, () => new Float64Array(c));
  const mW1 = zMat(H, D), vW1 = zMat(H, D), mb1 = new Float64Array(H), vb1 = new Float64Array(H);
  const mW2 = zMat(K, H), vW2 = zMat(K, H), mb2 = new Float64Array(K), vb2 = new Float64Array(K);
  let stepT = 0;

  const idx = Array.from({ length: dataset.length }, (_, i) => i);
  const totalSteps = epochs * Math.max(1, Math.ceil(idx.length / batchSize));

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
      const lr = cosineLr(baseLr, stepT, totalSteps);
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

      let normSq = 0;
      for (let i = 0; i < K; i++) {
        normSq += gb2[i] * gb2[i];
        for (let j = 0; j < H; j++) normSq += gW2[i][j] * gW2[i][j];
      }
      for (let i = 0; i < H; i++) {
        normSq += gb1[i] * gb1[i];
        for (let j = 0; j < D; j++) normSq += gW1[i][j] * gW1[i][j];
      }
      const gScale = normSq > clipNorm * clipNorm ? (clipNorm / Math.sqrt(normSq)) : 1.0;

      const bc1 = 1 - Math.pow(b1, stepT), bc2 = 1 - Math.pow(b2, stepT);
      const upd = (p, g, mA, vA, reg) => {
        const gc = g * gScale;
        const mN = b1 * mA + (1 - b1) * gc;
        const vN = b2 * vA + (1 - b2) * gc * gc;
        const pDec = reg ? p * (1 - lr * wd) : p;
        return [pDec - lr * (mN / bc1) / (Math.sqrt(vN / bc2) + eps), mN, vN];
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
  if (W && W.ver >= 2 && W.inDim === AlphaCr.IN_DIM && W.PF && W.PFZ && W.PWL && W.PBZ) {
    return JSON.parse(JSON.stringify(W));
  }
  const fresh = AlphaCr.createEmptyWeights(Date.now() & 0xffff);
  if (W && W.gen) fresh.gen = W.gen;
  if (W && W.games) fresh.games = W.games;
  return fresh;
}

function loadHofWeights(hofDir, champW) {
  const list = [];
  if (champW) list.push(champW);
  if (hofDir && fs.existsSync(hofDir)) {
    const files = fs.readdirSync(hofDir).filter(f => f.endsWith(".json")).sort();
    for (const f of files) {
      try {
        const w = JSON.parse(fs.readFileSync(path.join(hofDir, f), "utf8"));
        if (w && w.inDim === AlphaCr.IN_DIM) list.push(w);
      } catch (e) {}
    }
  }
  return list;
}

/* ---------- Main CLI ---------- */
async function main() {
  const args = process.argv.slice(2);
  const oversPool = [5, 10, 10, 20];

  // Mode 1: Train 1 candidate from AC_CUR -> AC_OUT
  if (args[0] === "train") {
    const t0 = Date.now();
    const curFile = process.env.AC_CUR || WEIGHTS_FILE;
    const champFile = process.env.AC_CHAMP || WEIGHTS_FILE;
    const outFile = process.env.AC_OUT || path.join(os.tmpdir(), "ac_cand.json");
    const replayFile = process.env.AC_REPLAY || "";
    const hofDir = process.env.AC_HOF_DIR || "";
    const nMatches = Math.max(8, +(process.env.AC_MATCHES || 320));
    const searchFrac = clamp(+(process.env.AC_SEARCH_FRAC || 0.50), 0, 1);

    let curW = null, champW = null;
    try { curW = JSON.parse(fs.readFileSync(curFile, "utf8")); } catch (e) {}
    try { champW = JSON.parse(fs.readFileSync(champFile, "utf8")); } catch (e) {}
    const cand = ensureV2(curW);
    const refW = champW ? ensureV2(champW) : ensureV2(cand);
    const hofWeights = loadHofWeights(hofDir, refW);

    let focus = null, pool = oversPool;
    try {
      const L = JSON.parse(fs.readFileSync(process.env.AC_LESSONS || path.join(__dirname, "lessons.json"), "utf8"));
      if (L && L.focus) {
        focus = L.focus;
        const d = (focus.bat && focus.bat.death > 1.15) || (focus.bowl && focus.bowl.death > 1.15);
        const pp = (focus.bat && focus.bat.pp > 1.15) || (focus.bowl && focus.bowl.pp > 1.15);
        pool = d ? [5, 5, 10, 10, 20] : pp ? [10, 10, 20, 20, 5] : oversPool;
        console.log("LESSONS focus " + JSON.stringify(focus) + " overs " + pool.join(","));
      }
    } catch (e) {}

    const sp = await collectSelfPlayParallel(cand, refW, hofWeights, nMatches, pool, focus, searchFrac);

    // Mix fresh samples with persistent replay buffer (50/50) to kill catastrophic forgetting
    const replay = loadReplayBuffer(replayFile);
    const valDs = mixWithReplay(sp.selfVal, replay.selfVal, 1.0);
    const batDs = mixWithReplay(sp.batPol, replay.batPol, 0.9);
    const batZDs = mixWithReplay(sp.batZonePol, replay.batZonePol, 0.9);
    const bowlDs = mixWithReplay(sp.bowlPol, replay.bowlPol, 0.9);
    const lineDs = mixWithReplay(sp.linePol, replay.linePol, 0.9);
    const fldDs = mixWithReplay(sp.fldPol, replay.fldPol, 0.9);
    const fldZDs = mixWithReplay(sp.fldZonePol, replay.fldZonePol, 0.9);

    trainValueHead(cand, valDs, { epochs: 6, lr: 0.0018, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PB, batDs, { epochs: 5, lr: 0.0028, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PBZ, batZDs, { epochs: 5, lr: 0.0028, batchSize: 128, quiet: true });
    trainPolicyHead(cand.PW, bowlDs, { epochs: 5, lr: 0.0028, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PWL, lineDs, { epochs: 5, lr: 0.0028, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PF, fldDs, { epochs: 5, lr: 0.0028, batchSize: 256, quiet: true });
    trainPolicyHead(cand.PFZ, fldZDs, { epochs: 5, lr: 0.0028, batchSize: 128, quiet: true });

    // Append fresh samples to replay buffer and save compressed cache
    if (replayFile) {
      for (const k of Object.keys(REPLAY_CAPS)) replay[k].push(...sp[k]);
      saveReplayBuffer(replayFile, replay);
    }

    cand.games = (cand.games || 0) + nMatches;
    const clean = roundWeights(cand);
    fs.writeFileSync(outFile, JSON.stringify(clean));
    const sec = +((Date.now() - t0) / 1000).toFixed(1);
    console.log("ACCAND " + JSON.stringify({
      file: outFile,
      games: clean.games,
      sec,
      workers: getWorkerCount(Math.ceil(nMatches / 4)),
      searchFrac,
      hofCount: hofWeights.length,
      val: valDs.length,
      bat: batDs.length,
      bowl: bowlDs.length,
      replayVal: replay.selfVal.length
    }));
    return;
  }

  // Mode 2: Parallel swapped-side A/B benchmark AC_CAND vs AC_CUR
  if (args[0] === "bench") {
    const n = Math.max(4, +(args[1] || 80));
    const ov = Math.max(5, +(args[2] || 10));
    const curW = JSON.parse(fs.readFileSync(process.env.AC_CUR, "utf8"));
    const candW = JSON.parse(fs.readFileSync(process.env.AC_CAND, "utf8"));
    const res = await runHeadToHeadParallel(candW, curW, Math.max(2, Math.floor(n / 2)), ov);
    console.log("ACAB " + JSON.stringify(res));
    return;
  }

  // Mode 3: Parallel swapped-side Rules anchor check AC_CAND vs Rules
  if (args[0] === "rules-bench") {
    const n = Math.max(4, +(args[1] || 40));
    const ov = Math.max(5, +(args[2] || 10));
    const candW = JSON.parse(fs.readFileSync(process.env.AC_CAND || WEIGHTS_FILE, "utf8"));
    const res = await runHeadToHeadParallel(candW, false, Math.max(2, Math.floor(n / 2)), ov);
    console.log("ACRB " + JSON.stringify({ c: res.c, o: res.o, n: res.n, win: res.win }));
    return;
  }

  // Mode 4: Standalone benchmark + zero-mutation verification
  if (args.includes("--bench")) {
    const nIdx = args.indexOf("--bench");
    const total = +(args[nIdx + 1]) || 60;
    const W = JSON.parse(fs.readFileSync(WEIGHTS_FILE, "utf8"));
    testZeroMutation(W);
    const t0 = Date.now();
    const res = await runHeadToHeadParallel(W, false, Math.max(2, Math.floor(total / 2)), 10);
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`AlphaCr Gen ${W.gen} vs Rules (${res.n} matches, 10ov): ${(res.win * 100).toFixed(1)}% WR in ${sec}s`);
    return;
  }

  // Default: zero-mutation sanity check
  const W = fs.existsSync(WEIGHTS_FILE) ? JSON.parse(fs.readFileSync(WEIGHTS_FILE, "utf8")) : AlphaCr.createEmptyWeights(20260527);
  testZeroMutation(W);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
