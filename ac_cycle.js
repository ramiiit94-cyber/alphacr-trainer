"use strict";
/* ac_cycle.js — one training cycle for the public AlphaCr trainer (v530)
   1. CHALLENGER: training continues from challenger.json (the last rejected version) instead of
      restarting from the champion, so learning adds up run after run. Reset after 5 straight losses.
   2. LESSONS:    the A/B test records, phase by phase, where the challenger scored less / lost more
      wickets than the champion, and which intents it chose there. Saved to lessons.json.
   3. FOCUS:      lessons.json tells the next training run to weight those phases more and to play
      more matches of the format that has more of them.
   Env: AC_MATCHES (default 300), FORCE_ADOPT ("true"/"false"). Writes GITHUB_OUTPUT if present. */
const fs = require("fs"), path = require("path");
const { execFileSync } = require("child_process");
const DIR = __dirname;
const CHAMP = path.join(DIR, "alphacr_w.json"), CHAL = path.join(DIR, "challenger.json"), LES = path.join(DIR, "lessons.json");
const CAND = "/tmp/ac_cand.json", MAX_LOSSES = 5;
const matches = String(process.env.AC_MATCHES || "300"), force = String(process.env.FORCE_ADOPT || "false") === "true";
const run = (args, env) => execFileSync(process.execPath, [path.join(DIR, "alphacr_train.js"), ...args],
  { env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 1 << 26 });
const out = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
const read = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return null; } };

const champ = read(CHAMP);
let chal = read(CHAL);
if (chal && (chal.inDim !== champ.inDim || (chal.losses || 0) >= MAX_LOSSES)) { console.log("challenger reset (" + (chal.losses || 0) + " straight losses)"); chal = null; }
const base = chal || champ;
const baseF = "/tmp/ac_base.json"; fs.writeFileSync(baseF, JSON.stringify(base));
console.log(`Training from ${chal ? "CHALLENGER (" + (chal.losses || 0) + " losses so far, " + (chal.games || 0) + " games)" : "CHAMPION gen " + (champ.gen || 0)} on ${matches} matches`);

// 1+3: train (alphacr_train.js reads lessons.json for focus)
const tOut = run(["train"], { AC_CUR: baseF, AC_OUT: CAND, AC_MATCHES: matches, AC_LESSONS: LES });
console.log(tOut.split("\n").filter(l => /ACCAND|LESSONS/.test(l)).join("\n"));

// 2: A/B test candidate vs champion, collecting lessons
const tot = { c: 0, o: 0, rc: 0, bc: 0, ro: 0, bo: 0, n: 0 };
const z = () => ({ pp: { r: 0, b: 0, w: 0 }, mid: { r: 0, b: 0, w: 0 }, death: { r: 0, b: 0, w: 0 } });
const les = { candBat: z(), baseBat: z(), intents: { pp: {}, mid: {}, death: {} }, lossesBatFirst: 0, lossesChasing: 0 };
for (const ov of ["10", "20"]) {
  const b = run(["bench", process.env.AC_BENCH || "60", ov], { AC_CUR: CHAMP, AC_CAND: CAND });
  const r = JSON.parse(/ACAB (.*)/.exec(b)[1]);
  for (const k in tot) tot[k] += r[k] || 0;
  if (r.les) {
    for (const side of ["candBat", "baseBat"]) for (const ph of ["pp", "mid", "death"]) for (const k of ["r", "b", "w"]) les[side][ph][k] += r.les[side][ph][k];
    for (const ph of ["pp", "mid", "death"]) for (const it in r.les.intents[ph]) les.intents[ph][it] = (les.intents[ph][it] || 0) + r.les.intents[ph][it];
    les.lossesBatFirst += r.les.lossesBatFirst; les.lossesChasing += r.les.lossesChasing;
  }
}
const win = tot.c / Math.max(1, tot.c + tot.o);
const ec = tot.rc / Math.max(1, tot.bc) * 6, eo = tot.ro / Math.max(1, tot.bo) * 6;
console.log(`A/B Result: candidate won ${(win * 100).toFixed(1)}% (${tot.c}/${tot.n}), RPO ${ec.toFixed(2)} vs ${eo.toFixed(2)}`);

// lessons: compare phase by phase. Batting: runs per over & balls per wicket. Bowling = the champion's batting against it.
const rpo = p => p.b ? p.r / p.b * 6 : 0, bpw = p => p.w ? p.b / p.w : p.b;
const report = { at: new Date().toISOString(), winPct: +(win * 100).toFixed(1), matches: tot.n, phases: {}, focus: { bat: {}, bowl: {} }, notes: [] };
const NAME = { pp: "powerplay", mid: "middle overs", death: "death overs" };
for (const ph of ["pp", "mid", "death"]) {
  const cb = les.candBat[ph], bb = les.baseBat[ph];
  const row = { batRPO: +rpo(cb).toFixed(2), champBatRPO: +rpo(bb).toFixed(2), batBallsPerWkt: +bpw(cb).toFixed(1), champBallsPerWkt: +bpw(bb).toFixed(1), intents: les.intents[ph] };
  report.phases[ph] = row;
  // batting weak: scored slower, or lost wickets faster
  const batGap = rpo(bb) - rpo(cb), wktGap = bpw(bb) - bpw(cb);
  report.focus.bat[ph] = +(1 + Math.min(0.8, Math.max(0, batGap * 0.25) + Math.max(0, wktGap / Math.max(6, bpw(bb)) * 0.6))).toFixed(2);
  // in a head-to-head, "candidate scored less in this phase" means its batting was weaker OR its bowling leakier there,
  // so the same phase gets extra training for both
  report.focus.bowl[ph] = +(1 + Math.min(0.8, Math.max(0, batGap * 0.2))).toFixed(2);
  if (batGap > 0.3) report.notes.push(`In the ${NAME[ph]}: its side scored ${rpo(cb).toFixed(1)} an over vs champion's ${rpo(bb).toFixed(1)} (weaker batting or leakier bowling there)`);
  if (wktGap > 2) report.notes.push(`In the ${NAME[ph]}: its batters lost a wicket every ${bpw(cb).toFixed(0)} balls vs champion's every ${bpw(bb).toFixed(0)}`);
  const tI = Object.values(les.intents[ph]).reduce((a, x) => a + x, 0);
  if (tI) report.notes.push(`Intents in the ${NAME[ph]}: ` + Object.entries(les.intents[ph]).map(([k, v]) => `${k} ${Math.round(v / tI * 100)}%`).join(", "));
}
report.notes.push(`Losses batting first: ${les.lossesBatFirst}, losses chasing: ${les.lossesChasing}`);
fs.writeFileSync(LES, JSON.stringify(report, null, 2));
console.log("LESSONS:\n  " + report.notes.join("\n  "));

const ok = force || win >= 0.515 || (win >= 0.505 && ec >= eo + 0.20);
const cand = read(CAND);
if (ok) {
  cand.gen = (champ.gen || 0) + 1; delete cand.losses;
  fs.writeFileSync(CHAMP, JSON.stringify(cand));
  try { fs.unlinkSync(CHAL); } catch (e) {}
  out("adopted", "true"); out("gen", cand.gen); out("win", (win * 100).toFixed(1)); out("games", cand.games);
  console.log(`ADOPTED Gen ${cand.gen} (${cand.games} games)`);
} else {
  cand.losses = (chal ? (chal.losses || 0) : 0) + 1; cand.gen = champ.gen || 0;
  fs.writeFileSync(CHAL, JSON.stringify(cand));
  out("adopted", "false");
  console.log(`Rejected — kept as challenger (${cand.losses}/${MAX_LOSSES} straight losses); next run continues training it`);
}
