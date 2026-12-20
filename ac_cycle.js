"use strict";
/* ac_cycle.js — AlphaCr v3.0 Grandmaster Training Cycle Orchestrator
   1. CHALLENGER:   Continues training from challenger.json until promoted (resets after 5 straight losses).
   2. SEARCH + TD:  alphacr_train.js runs multi-core search-guided self-play (2-ball Expectimax),
                    TD(lambda) value targets, Advantage-Weighted policy targets, and a cached replay buffer.
   3. HALL OF FAME: Stores up to 6 milestone champions in hof/ for PFSP League sparring (prevents cycling).
   4. TRUE ELO:     Tracks smooth Elo progression + vs-Rules anchor WR in elo_history.json.
   5. LESSONS:      Records phase-by-phase weaknesses in lessons.json to steer the next cycle's focus.
   Env: AC_MATCHES (default 320), AC_BENCH (default 80 per format = 160 total), FORCE_ADOPT ("true"/"false"). */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const DIR = __dirname;
const CHAMP = path.join(DIR, "alphacr_w.json");
const CHAL = path.join(DIR, "challenger.json");
const LES = path.join(DIR, "lessons.json");
const ELO_FILE = path.join(DIR, "elo_history.json");
const HOF_DIR = path.join(DIR, "hof");
const REPLAY = path.join(DIR, "replay_buf.json.gz");
const CAND = "/tmp/ac_cand.json";
const MAX_LOSSES = 5;
const MAX_HOF = 6;

const matches = String(process.env.AC_MATCHES || "320");
const benchPerFmt = String(process.env.AC_BENCH || "80");
const rulesBenchN = String(process.env.AC_RULES_BENCH || "40");
const force = String(process.env.FORCE_ADOPT || "false") === "true";

const run = (args, env) => execFileSync(
  process.execPath,
  [path.join(DIR, "alphacr_train.js"), ...args],
  { env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 1 << 26 }
);
const out = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
const read = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return null; } };

function eloDeltaFromWinRate(wr) {
  const p = Math.max(0.05, Math.min(0.95, wr));
  return Math.round(-400 * Math.log10(1 / p - 1));
}

function updateHallOfFame(champObj) {
  try {
    fs.mkdirSync(HOF_DIR, { recursive: true });
    const name = `gen_${String(champObj.gen || 0).padStart(4, "0")}.json`;
    fs.writeFileSync(path.join(HOF_DIR, name), JSON.stringify(champObj));
    const files = fs.readdirSync(HOF_DIR).filter(f => f.endsWith(".json")).sort();
    while (files.length > MAX_HOF) {
      // Keep oldest anchor + most recent champions (drop second-oldest to maintain spread)
      const drop = files.splice(1, 1)[0];
      try { fs.unlinkSync(path.join(HOF_DIR, drop)); } catch (e) {}
    }
  } catch (e) {
    console.warn("HoF update skipped:", e.message);
  }
}

const champ = read(CHAMP);
if (!champ) throw new Error("Missing champion weights file: " + CHAMP);

// Seed Hall of Fame with current champion if empty
if (!fs.existsSync(HOF_DIR) || !fs.readdirSync(HOF_DIR).some(f => f.endsWith(".json"))) {
  updateHallOfFame(champ);
}

let chal = read(CHAL);
if (chal && (chal.inDim !== champ.inDim || (chal.losses || 0) >= MAX_LOSSES)) {
  console.log("challenger reset (" + (chal.losses || 0) + " straight losses)");
  chal = null;
}
const base = chal || champ;
const baseF = "/tmp/ac_base.json";
fs.writeFileSync(baseF, JSON.stringify(base));
console.log(
  `AlphaCr v3.0 Training from ${
    chal
      ? "CHALLENGER (" + (chal.losses || 0) + " losses so far, " + (chal.games || 0) + " games)"
      : "CHAMPION gen " + (champ.gen || 0) + " (" + (champ.games || 0) + " games)"
  } on ${matches} search-guided matches`
);

// 1. Train candidate (parallel search-guided self-play + TD(lambda) + AWR + replay buffer + PFSP HoF)
const tOut = run(["train"], {
  AC_CUR: baseF,
  AC_CHAMP: CHAMP,
  AC_OUT: CAND,
  AC_MATCHES: matches,
  AC_LESSONS: LES,
  AC_HOF_DIR: HOF_DIR,
  AC_REPLAY: REPLAY
});
console.log(tOut.split("\n").filter(l => /ACCAND|LESSONS/.test(l)).join("\n"));

// 2. Parallel swapped-side A/B benchmark: Candidate vs Champion across 10-over & 20-over
const tot = { c: 0, o: 0, rc: 0, bc: 0, ro: 0, bo: 0, n: 0 };
const z = () => ({ pp: { r: 0, b: 0, w: 0 }, mid: { r: 0, b: 0, w: 0 }, death: { r: 0, b: 0, w: 0 } });
const les = { candBat: z(), baseBat: z(), intents: { pp: {}, mid: {}, death: {} }, lossesBatFirst: 0, lossesChasing: 0 };

for (const ov of ["10", "20"]) {
  const b = run(["bench", benchPerFmt, ov], { AC_CUR: CHAMP, AC_CAND: CAND });
  const r = JSON.parse(/ACAB (.*)/.exec(b)[1]);
  for (const k in tot) tot[k] += r[k] || 0;
  if (r.les) {
    for (const side of ["candBat", "baseBat"]) {
      for (const ph of ["pp", "mid", "death"]) {
        for (const k of ["r", "b", "w"]) les[side][ph][k] += r.les[side][ph][k];
      }
    }
    for (const ph of ["pp", "mid", "death"]) {
      for (const it in r.les.intents[ph]) {
        les.intents[ph][it] = (les.intents[ph][it] || 0) + r.les.intents[ph][it];
      }
    }
    les.lossesBatFirst += r.les.lossesBatFirst;
    les.lossesChasing += r.les.lossesChasing;
  }
}

const win = tot.c / Math.max(1, tot.c + tot.o);
const ec = tot.rc / Math.max(1, tot.bc) * 6;
const eo = tot.ro / Math.max(1, tot.bo) * 6;
console.log(`A/B Result: candidate won ${(win * 100).toFixed(1)}% (${tot.c}/${tot.n}), RPO ${ec.toFixed(2)} vs ${eo.toFixed(2)}`);

// 3. Phase-by-phase diagnostic lessons
const rpo = p => (p.b ? p.r / p.b * 6 : 0);
const bpw = p => (p.w ? p.b / p.w : p.b);
const report = {
  at: new Date().toISOString(),
  winPct: +(win * 100).toFixed(1),
  matches: tot.n,
  phases: {},
  focus: { bat: {}, bowl: {} },
  notes: []
};
const NAME = { pp: "powerplay", mid: "middle overs", death: "death overs" };
for (const ph of ["pp", "mid", "death"]) {
  const cb = les.candBat[ph], bb = les.baseBat[ph];
  report.phases[ph] = {
    batRPO: +rpo(cb).toFixed(2),
    champBatRPO: +rpo(bb).toFixed(2),
    batBallsPerWkt: +bpw(cb).toFixed(1),
    champBallsPerWkt: +bpw(bb).toFixed(1),
    intents: les.intents[ph]
  };
  const batGap = rpo(bb) - rpo(cb), wktGap = bpw(bb) - bpw(cb);
  report.focus.bat[ph] = +(1 + Math.min(0.8, Math.max(0, batGap * 0.25) + Math.max(0, wktGap / Math.max(6, bpw(bb)) * 0.6))).toFixed(2);
  report.focus.bowl[ph] = +(1 + Math.min(0.8, Math.max(0, batGap * 0.2))).toFixed(2);
  if (batGap > 0.3) report.notes.push(`In the ${NAME[ph]}: its side scored ${rpo(cb).toFixed(1)} an over vs champion's ${rpo(bb).toFixed(1)}`);
  if (wktGap > 2) report.notes.push(`In the ${NAME[ph]}: its batters lost a wicket every ${bpw(cb).toFixed(0)} balls vs champion's every ${bpw(bb).toFixed(0)}`);
  const tI = Object.values(les.intents[ph]).reduce((a, x) => a + x, 0);
  if (tI) report.notes.push(`Intents in the ${NAME[ph]}: ` + Object.entries(les.intents[ph]).map(([k, v]) => `${k} ${Math.round(v / tI * 100)}%`).join(", "));
}
report.notes.push(`Losses batting first: ${les.lossesBatFirst}, losses chasing: ${les.lossesChasing}`);
fs.writeFileSync(LES, JSON.stringify(report, null, 2));
console.log("LESSONS:\n  " + report.notes.join("\n  "));

// 4. Promotion Gate + True Elo History + Hall of Fame Update
const eloHist = read(ELO_FILE) || {
  currentElo: 1500,
  history: [{ gen: champ.gen || 0, games: champ.games || 0, elo: 1500, at: new Date().toISOString() }]
};

const ok = force || win >= 0.515 || (win >= 0.505 && ec >= eo + 0.18);
const cand = read(CAND);

if (ok) {
  // Optional Rules anchor check on newly promoted champion
  let rulesWr = null;
  try {
    const rb = run(["rules-bench", rulesBenchN, "10"], { AC_CAND: CAND });
    const rr = JSON.parse(/ACRB (.*)/.exec(rb)[1]);
    rulesWr = +(rr.win * 100).toFixed(1);
    console.log(`Rules Anchor Check (${rr.n} matches, 10ov): ${rulesWr}% WR`);
  } catch (e) {}

  cand.gen = (champ.gen || 0) + 1;
  delete cand.losses;
  const delta = Math.max(1, eloDeltaFromWinRate(win));
  eloHist.currentElo = (eloHist.currentElo || 1500) + delta;
  eloHist.history.push({
    at: new Date().toISOString(),
    gen: cand.gen,
    games: cand.games,
    elo: eloHist.currentElo,
    delta,
    abWinPct: +(win * 100).toFixed(1),
    rulesWinPct: rulesWr
  });
  if (eloHist.history.length > 200) eloHist.history = eloHist.history.slice(-200);

  fs.writeFileSync(CHAMP, JSON.stringify(cand));
  fs.writeFileSync(ELO_FILE, JSON.stringify(eloHist, null, 2));
  updateHallOfFame(cand);
  try { fs.unlinkSync(CHAL); } catch (e) {}

  out("adopted", "true");
  out("gen", cand.gen);
  out("win", (win * 100).toFixed(1));
  out("games", cand.games);
  out("elo", eloHist.currentElo);
  console.log(`ADOPTED Gen ${cand.gen} (${cand.games} games, Elo ${eloHist.currentElo} [+${delta}])`);
} else {
  cand.losses = (chal ? (chal.losses || 0) : 0) + 1;
  cand.gen = champ.gen || 0;
  fs.writeFileSync(CHAL, JSON.stringify(cand));
  if (!fs.existsSync(ELO_FILE)) fs.writeFileSync(ELO_FILE, JSON.stringify(eloHist, null, 2));
  out("adopted", "false");
  out("elo", eloHist.currentElo || 1500);
  console.log(`Rejected — kept as challenger (${cand.losses}/${MAX_LOSSES} straight losses); next run continues training it`);
}
