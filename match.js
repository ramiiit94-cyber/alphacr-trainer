"use strict";
/* Ball-by-ball T20 match engine + tournament for the IPL Auction Room.
   Every ball: batting side picks an intent, bowling side picks a delivery. The result comes from
   player skill, the intent-vs-delivery matchup, match phase and how predictable the bowler is. */
const { P, OS, SPIN, OPEN, YOUNG, STATS, SLOTS, style: _STY0, attr: ATT, spotStats, spotsLegal: _SL620, presetSpots, fldOfSpots } = require("./public/data.js");
const _REAL_LHB = new Set("Gayle;Chris Gayle;David Warner;Gautam Gambhir;Shikhar Dhawan;Yuvraj Singh;Suresh Raina;Matthew Hayden;Michael Hussey;Ravindra Jadeja;Rishabh Pant;Ishan Kishan;Yashasvi Jaiswal;Sai Sudharsan;Rinku Singh;Shivam Dube;Sam Curran;Travis Head;Quinton de Kock;Nicholas Pooran;Tilak Varma;Abhishek Sharma;Axar Patel;Sunil Narine;Trent Boult;Mitchell Starc;Arshdeep Singh;T Natarajan;Mustafizur Rahman;Khaleel Ahmed;Kuldeep Yadav;Jaydev Unadkat;Ashish Nehra;Zaheer Khan;Sourav Ganguly;Adam Gilchrist;Kumar Sangakkara;Sanath Jayasuriya;Ben Stokes;David Miller;Shimron Hetmyer;Devon Conway;Rachin Ravindra;Moeen Ali;Devdutt Padikkal;Nitish Rana;Venkatesh Iyer;Washington Sundar;Krunal Pandya;Rahul Tewatia;Ryan Rickelton;Eoin Morgan;JP Duminy;Graeme Smith;Shaun Marsh;Parthiv Patel;Irfan Pathan;Jesse Ryder;Corey Anderson;James Faulkner;Daniel Vettori;Mitchell Johnson;Doug Bollinger;Dirk Nannes;Mitchell McClenaghan;Mitchell Santner;Marco Jansen;Josh Little;Mohsin Khan;Harpreet Brar;Shahbaz Ahmed;Mahipal Lomror;Abhishek Porel;Nehal Wadhera;Priyansh Arya;Vaibhav Suryavanshi;Rilee Rossouw;Evin Lewis;Sherfane Rutherford;Jacob Bethell;Alex Carey;Kamindu Mendis;David Willey;Daniel Sams;Spencer Johnson;Reece Topley;Obed McCoy;Wayne Parnell;Noor Ahmad;Sai Kishore;Tabraiz Shamsi;Keshav Maharaj;Shakib Al Hasan;Akeal Hosein;Lalit Yadav;Bipul Sharma;Pawan Negi;Shahbaz Nadeem;Pragyan Ojha;RP Singh;Pradeep Sangwan;Barinder Sran;Saurabh Tiwary;Mukesh Choudhary;Chetan Sakariya;Arshad Khan;Swapnil Asnodkar;Ashok Menaria;Shadab Jakati;Murali Kartik;Iqbal Abdulla;Albie Morkel".split(";"));
const STY = i => { const s = _STY0(i); if (P[i]) s.lh = _REAL_LHB.has(P[i][0]); return s; };
const spotsLegal = (sp, ph) => _SL620(sp, ph === 1 ? 2 : ph); /* v620: real T20 rule: 2 outside the circle in the powerplay, 5 after it */
let PROF = { b: {}, o: {}, s: {}, l: {} }; try { PROF = require("./public/profiles.js"); } catch (e) { /* real-player profiles are optional */ }
let AlphaCr = null; try { AlphaCr = require("./alphacr.js"); } catch (e) { /* optional Hybrid AlphaZero-Cricket module */ }
const _D = require("./public/data.js"); // an old data.js on the server must never freeze a match: fall back to "everything allowed"
const arsenal = _D.arsenal || (() => ["Y", "B", "S", "C", "L", "O", "I", "G", "A", "F", "K"]), batShots = _D.batShots || (() => ({ ramp: true, sweep: true }));

const INTENTS = ["def", "neu", "agg", "hard"];
const PACE = ["york", "bounce", "good", "slow", "wide"], SPIN_D = ["stock", "flight", "arm", "googly"];
const DNAME = { full: "missed yorker, full toss", york: "yorker", bounce: "bouncer", good: "good length ball", slow: "slower ball", wide: "outside off", stock: "stock ball", flight: "flighted ball", arm: "quicker arm ball", googly: "wrong'un" };
const rnd = () => Math.random();
const SIX_CAL = 4.0;
/* v298 AI balance knobs, tuned with balance.js against IPL 2025 (9.6 RPO, ~19 sixes, ~32 fours, ~12-13 wkts a match, about a third dot balls) */
const AIK = { hN: .08, hDeath: .22, hSet: .10, hLoft: .10, hPP: .06, hA: .55, k6: 1.12, k4: 1.20, k1: .74, k2: .82, kd: 1.85, kw: 1.10 };
const LENW = { york: .60, full: .86, good: .80, short: .85, bouncer: 1.10 }; /* v518: full balls were 1.10x (37% deadlier than good length & stacking with fitLv -> ~1 in 3 wickets) */
const pickW = o => { let t = 0; for (const k in o) t += o[k]; let x = rnd() * t; for (const k in o) { x -= o[k]; if (x <= 0) return k; } return Object.keys(o)[0]; };
const pick = a => a[Math.floor(rnd() * a.length)];
const nm = i => P[i][0];
const last = n => { const w = nm(n).split(" "); return w.length > 1 ? w.slice(1).join(" ") : w[0]; };

let PL_EVO = {}, PL_EVO_NEW = {};
/* running average batting / bowling performance score per format (0: two overs, 1: five, 2: ten, 3: twenty): the zero point for form and rating changes */
let PERF_MU = [{ b: -0.10, w: 0.36, nb: 300, nw: 300 }, { b: 0.08, w: 0.29, nb: 300, nw: 300 }, { b: 0.02, w: 0.37, nb: 300, nw: 300 }, { b: 0.02, w: 0.54, nb: 300, nw: 300 }], PERF_MU_DIRTY = false, PERF_NEW = [];
const perfTake = () => { const o = PERF_NEW; PERF_NEW = []; return o; }, perfMu = () => PERF_MU;
const _BAT_AR_SET = (_D && _D.BAT_AR) || new Set("Hardik Pandya;Cameron Green;Marcus Stoinis;Shivam Dube;Nitish Kumar Reddy;Glenn Maxwell;Liam Livingstone;Mitchell Marsh;Riyan Parag;Abhishek Sharma;Venkatesh Iyer;Will Jacks;Rachin Ravindra;Daryl Mitchell;Kieron Pollard;Shane Watson;Jacques Kallis;Yuvraj Singh;Yusuf Pathan;Andrew Symonds;JP Duminy;Rahul Tewatia;Deepak Hooda;Kyle Mayers;Sherfane Rutherford;Jacob Bethell;Kamindu Mendis;Naman Dhir;Ramandeep Singh;Vijay Shankar;Azmatullah Omarzai".split(";"));
const _BOWL_AR_SET = new Set("Sunil Narine;Ravindra Jadeja;Axar Patel;Dwayne Bravo;Sam Curran;Marco Jansen;Krunal Pandya;Washington Sundar;Mitchell Santner;Jason Holder;Shardul Thakur;Harpreet Brar;Shahbaz Ahmed;Chris Morris;Irfan Pathan;Shaun Pollock;James Faulkner;Albie Morkel;Romario Shepherd;Tom Curran;David Willey;Sean Abbott;Daniel Sams;Moeen Ali;Shakib Al Hasan;Ravichandran Ashwin;R Ashwin;Deepak Chahar;Pat Cummins;Rashid Khan".split(";"));
const _GENUINE_BAT_BOWL = new Set("Hardik Pandya;Andre Russell;Shane Watson;Jacques Kallis;Ben Stokes;Cameron Green;Mitchell Marsh;Marcus Stoinis;Azmatullah Omarzai".split(";"));
const _FIFTH_BOWL_AR = new Set("Kieron Pollard;Andrew Symonds;Yuvraj Singh;Glenn Maxwell;Liam Livingstone;Nitish Kumar Reddy;Will Jacks;Rachin Ravindra;Yusuf Pathan;JP Duminy;Jacob Bethell;Kamindu Mendis".split(";"));
const _PART_AR_SET = new Set("Shivam Dube;Abhishek Sharma;Riyan Parag;Venkatesh Iyer;Rahul Tewatia;Daryl Mitchell;Deepak Hooda;Vijay Shankar;Naman Dhir;Ramandeep Singh;Kyle Mayers;Sherfane Rutherford".split(";"));
const _BOWL_HITTER = new Set("Rashid Khan;Pat Cummins;R Ashwin;Ravichandran Ashwin;Harbhajan Singh;Deepak Chahar;Mitchell Starc;Bhuvneshwar Kumar;Jofra Archer;Wanindu Hasaranga;Noor Ahmad".split(";"));
const _LEG_SPIN = new Set("Rashid Khan;Yuzvendra Chahal;Shane Warne;Ravi Bishnoi;Wanindu Hasaranga;Adam Zampa;Imran Tahir;Amit Mishra;Piyush Chawla;Rahul Chahar;Suyash Sharma;Mayank Markande;Shreyas Gopal;Karn Sharma;Adil Rashid;Digvesh Rathi;Vignesh Puthur".split(";"));
const _SLA_SPIN = new Set("Ravindra Jadeja;Axar Patel;Mitchell Santner;Krunal Pandya;Shakib Al Hasan;Sai Kishore;Harpreet Brar;Shahbaz Ahmed;Keshav Maharaj;Akeal Hosein;Daniel Vettori;Pragyan Ojha;Shahbaz Nadeem;Murali Kartik;M Siddharth;Iqbal Abdulla;Shadab Jakati;Pawan Negi;Bipul Sharma;Swapnil Singh".split(";"));

const _CR = _D.CR || {}; /* v310 career players carry their own batting and bowling skills */
/* v450: Single source of truth for decoupled Bat / Bowl / Field + 4x4x4 Sub-Stats + Phase Tags from data.js */
function baseBatSkill(i) { if (_CR[i]) return _CR[i].bat; return _D.baseBatSkill ? _D.baseBatSkill(i) : (P[i] ? P[i][3] : 50); }
function arBowlCut(p) { return _D.arBowlCut ? _D.arBowlCut(p) : 0; }
function baseBowlSkill(i) { if (_CR[i]) return _CR[i].bowl; return _D.baseBowlSkill ? _D.baseBowlSkill(i) : (P[i] ? P[i][3] : 50); }
function baseFldSkill(i) { return _D.baseFldSkill ? _D.baseFldSkill(i) : 72; }
function getSubStats(i) { return _D.getSubStats ? _D.getSubStats(i) : { bat: { tim: 70, pow: 70, spn: 70, fin: 70 }, bowl: { mov: 70, ctl: 70, var: 70, clu: 70 }, fld: { cat: 72, agi: 72, arm: 72, div: 72 }, phase: "MID" }; }
function bowlPhase(i) { return _D.bowlPhase ? _D.bowlPhase(i) : "MID"; }
/* how many overs this player really bowls in a T20 (out of 4): part-time all-rounders bowl 1-2, not a full spell */
const typOvers = i => { const p = P[i]; if (!p || p[1] === "BOWL") return 4; if (p[1] !== "AR") return 1; const st = STATS[p[0]] || [0, 0, 0]; if (st[0] < 20 || (typeof WSTY !== "undefined" && WSTY[p[0]])) return 3; const w = st[2] / st[0]; return w >= .55 ? 4 : w >= .40 ? 3 : w >= .25 ? 2 : 1; };
const isLegend = i => P[i] && P[i][4] === "L";
const isYoung = i => P[i] && P[i][4] !== "L" && (YOUNG ? YOUNG.has(P[i][0]) : (P[i][3] <= 80 && ((STATS[P[i][0]] && STATS[P[i][0]][0]) || 0) < 40));
const potentialCap = i => {
  if (!P[i]) return 85;
  const base = P[i][3];
  if (isLegend(i)) return base;
  if (isYoung(i) && P[i][1] === "BOWL" && !OS.has(P[i][0])) return Math.min(89, base + 7); // young Indian bowlers: the academy can turn a 76 into an 83
  if (isYoung(i)) return base >= 85 ? Math.min(90, base + 3) : base >= 79 ? Math.min(88, base + 5) : Math.min(85, base + 5);
  return Math.min(95, base + 2);
};
/* Player Development Programme & Academy Drill Mastery:
   Tracks 8 specialized cricket skills trained via Academy drills & Showcase sessions and feeds them directly into live 3D match physics! */
const ACAD_DRILLS = {
  power_hitting:   { role: "BAT", label: "Power Hitting",   desc: "+6% boundary power on Aggressive & Lofted shots" },
  strike_rotation: { role: "BAT", label: "Strike Rotation", desc: "-8% dot balls & sharper 1s/2s placement in gaps" },
  spin_reading:    { role: "BAT", label: "Spin Reading",    desc: "+2.5 effective batting rating vs spinners & wrong'uns" },
  yorker_accuracy: { role: "BOWL",label: "Yorker Precision",desc: "+2.5 death bowling rating & -30% missed yorker full-tosses" },
  slower_ball:     { role: "BOWL",label: "Deceptive Change",desc: "+10% slower-ball & cutter deception in middle/death overs" },
  swing_seam:      { role: "BOWL",label: "New-Ball Movement",desc: "+2.0 new-ball swing/spin bite & higher edge probability" },
  sprint_speed:    { role: "ALL", label: "Sprint & Fitness",desc: "Reduces pace fatigue penalty & boosts quick singles" },
  line_control:    { role: "BOWL",label: "Line & Length",   desc: "+2.5 control accuracy, fewer wides & tighter economy" },
  finishing_drills:{ role: "BAT", label: "Death Finishing", desc: "+2.5 clutch composure & boundary power in overs 16-20" },
  safe_hands:      { role: "ALL", label: "Safe Hands",      desc: "Reduces dropped-catch probability under high-ball pressure" }
};
function devSkills(i) {
  const e = PL_EVO[i] || (PL_EVO[i] = { bD: 0, wD: 0, m: 0 });
  if (!e.skills || e.skills.power_hitting == null) {
    const bGain = Math.max(0, e.bD || 0), wGain = Math.max(0, e.wD || 0);
    // v388: 0-100 gradual mastery scale (background AI coach trained)
    e.skills = {
      power_hitting:   +(Math.min(100, bGain * 17)).toFixed(1),
      strike_rotation: +(Math.min(100, bGain * 14)).toFixed(1),
      spin_reading:    +(Math.min(100, bGain * 12)).toFixed(1),
      yorker_accuracy: +(Math.min(100, wGain * 18)).toFixed(1),
      slower_ball:     +(Math.min(100, wGain * 17)).toFixed(1),
      swing_seam:      +(Math.min(100, wGain * 15)).toFixed(1),
      sprint_speed:    +(Math.min(100, (bGain + wGain) * 8)).toFixed(1),
      safe_hands:      +(Math.min(100, (bGain + wGain) * 7)).toFixed(1)
    };
    e.sk100 = 1;
  } else if (!e.sk100) {
    for (const k of Object.keys(e.skills)) e.skills[k] = +(Math.min(100, (e.skills[k] || 0) * 20)).toFixed(1);
    e.sk100 = 1;
  }
  return e.skills;
}
function runDrill(i, drillKey, intensity = 1) {
  if (!P[i] || isLegend(i)) return null;
  const sk = devSkills(i);
  const e = PL_EVO[i];
  const cap = potentialCap(i);
  const b0 = baseBatSkill(i), w0 = baseBowlSkill(i);
  const maxUpB = Math.max(0, Math.min(isYoung(i) ? 5 : 2, cap - b0));
  const maxUpW = Math.max(0, Math.min(isYoung(i) ? 5 : 2, cap - w0));
  const mult = (isYoung(i) ? 0.45 : 0.22) * Math.max(0.5, Math.min(2, intensity));
  if (drillKey && sk[drillKey] != null) {
    sk[drillKey] = +Math.min(100, (sk[drillKey] || 0) + mult * 4.5).toFixed(1); /* v450: fixed 0-100 scale clamp */
  }
  const dInfo = ACAD_DRILLS[drillKey];
  if (!dInfo || dInfo.role === "BAT" || dInfo.role === "ALL") {
    e.bD = +clamp((e.bD || 0) + mult * 0.42, -2, maxUpB).toFixed(2);
  }
  if (!dInfo || dInfo.role === "BOWL" || dInfo.role === "ALL") {
    e.wD = +clamp((e.wD || 0) + mult * 0.42, -2, maxUpW).toFixed(2);
  }
  PL_EVO_NEW[i] = e;
  return { i, name: P[i][0], drill: drillKey, skills: { ...sk }, bD: e.bD, wD: e.wD };
}
function autoTrainSquad(sq) {
  if (!Array.isArray(sq)) return [];
  const trained = [];
  for (const i of sq) {
    if (!P[i] || isLegend(i)) continue;
    const role = P[i][1];
    const drill = role === "BOWL"
      ? (isSpin(i) ? "slower_ball" : "yorker_accuracy")
      : role === "AR"
        ? ( _BAT_AR_SET.has(P[i][0]) ? "power_hitting" : "swing_seam" )
        : (OPEN.has(P[i][0]) ? "strike_rotation" : "power_hitting");
    if (isYoung(i) || P[i][3] <= 84) {
      const r = runDrill(i, drill, isYoung(i) ? 1.15 : 0.65);
      if (r) trained.push(r);
    }
  }
  return trained;
}
let DEV_GAINS = {};
function setDevGains(g) { DEV_GAINS = g || {}; }
let DEV_FX = { players: {}, teams: {} };
function setDevEffects(fx) { DEV_FX = fx || { players: {}, teams: {} }; }
function evoBatDelta(i) { if (isLegend(i)) return 0; const p = P[i], role = p ? p[1] : "BAT", e = PL_EVO[i], dg0 = +(DEV_GAINS[i] || 0); const dg = role === "BOWL" ? 0 : role === "AR" ? dg0 * (baseBatSkill(i) >= baseBowlSkill(i) ? 0.7 : 0.35) : dg0; const b0 = baseBatSkill(i), cap = Math.max(0, potentialCap(i) - b0); const raw = (e && e.bD ? e.bD : 0) + dg; return raw ? Math.max(-2, Math.min(cap, Math.round(raw * 10) / 10)) : 0; }
function evoBowlDelta(i) { if (isLegend(i)) return 0; const p = P[i], role = p ? p[1] : "BOWL", e = PL_EVO[i], dg0 = +(DEV_GAINS[i] || 0); const dg = (role === "BAT" || role === "WK") ? 0 : role === "AR" ? dg0 * (baseBowlSkill(i) > baseBatSkill(i) ? 0.7 : 0.35) : dg0; const w0 = baseBowlSkill(i), cap = Math.max(0, potentialCap(i) - w0); const raw = (e && e.wD ? e.wD : 0) + dg; return raw ? Math.max(-2, Math.min(cap, Math.round(raw * 10) / 10)) : 0; }
function batSkill(i) { const b0 = baseBatSkill(i), d = evoBatDelta(i); return Math.max(25, Math.min(potentialCap(i), Math.round(b0 + d))); }
function bowlSkill(i) { const w0 = baseBowlSkill(i), d = evoBowlDelta(i); return Math.max(20, Math.min(potentialCap(i), Math.round(w0 + d))); } // batters & batting part-timers bowl below frontline bowlers, while in-form squad players level up dynamically!
const isSpin = i => SPIN.has(nm(i));
/* what kind of spinner: off-spin, leg-spin (and mystery), left-arm orthodox, or left-arm wrist-spin ("chin"). It decides which way the ball turns against a left- or right-hander. */
const _LEG = new Set("Digvesh Rathi;Yuzvendra Chahal;Rashid Khan;Ravi Bishnoi;Varun Chakravarthy;Amit Mishra;Piyush Chawla;Imran Tahir;Adam Zampa;Sandeep Lamichhane;Mayank Markande;Rahul Chahar;Shane Warne;Anil Kumble;Sunil Narine".split(";")), _CHIN = new Set("Vignesh Puthur;Kuldeep Yadav;Noor Ahmad;Tabraiz Shamsi".split(";")), _LAO = new Set("Ravindra Jadeja;Axar Patel;Shahbaz Nadeem;Pragyan Ojha;Keshav Maharaj;Sai Kishore;Shakib Al Hasan;Krunal Pandya;Mitchell Santner;Harpreet Brar;Daniel Vettori;Akeal Hosein;Iqbal Abdulla;Murali Kartik;Shahbaz Ahmed;Pawan Negi;Bipul Sharma;Shadab Jakati;Lalit Yadav".split(";"));
/* pace bowlers: swing bowlers are dangerous with the new ball; express bowlers with bounce and raw pace */
const _SWING = new Set("Bhuvneshwar Kumar;Trent Boult;Tim Southee;Shaheen Afridi;Deepak Chahar;Mohammed Siraj;Mohammed Shami;Arshdeep Singh;Chris Woakes;Zaheer Khan;Praveen Kumar;Mitchell Starc;Reece Topley;David Willey;Josh Hazlewood;Ashish Nehra;Vinay Kumar;Dhawal Kulkarni;Sandeep Sharma;Jaydev Unadkat".split(";")), _EXPRESS = new Set("Umran Malik;Lockie Ferguson;Jofra Archer;Mayank Yadav;Anrich Nortje;Kagiso Rabada;Mark Wood;Shoaib Akhtar;Brett Lee;Dale Steyn;Mitchell Johnson;Harshit Rana;Gerald Coetzee;Spencer Johnson;Nuwan Thushara;Matheesha Pathirana".split(";"));
const paceKind = i => { const n = nm(i); return _SWING.has(n) ? "swing" : _EXPRESS.has(n) ? "fast" : "std"; };
/* spin kinds from real IPL ball-by-ball data (bowling style of each bowler with 60+ balls); the hand lists above fill in anyone the data could not match */
const SPINK = {"Ravindra Jadeja":"lao","Suresh Raina":"off","R Ashwin":"off","Muttiah Muralitharan":"off","Noor Ahmad":"chin","Krunal Pandya":"lao","Chris Gayle":"off","Yuzvendra Chahal":"leg","Glenn Maxwell":"off","Anil Kumble":"leg","Sunil Narine":"off","Shakib Al Hasan":"lao","Virender Sehwag":"off","Axar Patel":"lao","Kuldeep Yadav":"chin","Liam Livingstone":"off","Piyush Chawla":"leg","Shane Warne":"leg","Riyan Parag":"off","Rahul Tewatia":"leg","Travis Head":"off","Aiden Markram":"off","Washington Sundar":"off","Rashid Khan":"leg","Ravi Bishnoi":"leg","Deepak Hooda":"off","Krishnappa Gowtham":"off","Kumar Kartikeya":"lao","Pawan Negi":"lao","Shahbaz Nadeem":"lao","Murugan Ashwin":"leg","Jayant Yadav":"off","Mahipal Lomror":"lao","Nitish Rana":"off","Harpreet Brar":"lao","Lalit Yadav":"off","Vipraj Nigam":"leg","Rahul Chahar":"leg","Mayank Markande":"leg","Shreyas Gopal":"leg","Karn Sharma":"leg","Moeen Ali":"off","Will Jacks":"off","Adam Zampa":"leg","Mitchell Santner":"lao","Maheesh Theekshana":"off","Adil Rashid":"leg","Finn Allen":"lao","Mohammad Nabi":"off","Akeal Hosein":"lao","Tabraiz Shamsi":"chin","Y Venugopal Rao":"off","T Suman":"off","Ashok Menaria":"lao","Ramesh Powar":"off","Marlon Samuels":"off","Yusuf Pathan":"off","Pragyan Ojha":"lao","Iqbal Abdulla":"lao","Shadab Jakati":"lao","Murali Kartik":"lao","Kevin Pietersen":"off","Brad Hodge":"off","JP Duminy":"off","David Hussey":"off","Imran Tahir":"leg","Daniel Vettori":"lao","Tillakaratne Dilshan":"off","Johan Botha":"off","Andrew Symonds":"off","Amit Mishra":"leg","Sanath Jayasuriya":"lao"};
const spinKind = i => { const n = nm(i); if (SPINK[n]) return SPINK[n]; return _CHIN.has(n) ? "chin" : _LAO.has(n) ? "lao" : _LEG.has(n) ? "leg" : "off"; };
const turnsAway = (bowl, bat) => { const k = spinKind(bowl), lh = STY(bat).lh; return (k === "off" || k === "chin") ? lh : !lh; }; /* true: the ball turns away from this batter's bat; false: it turns in */
const isBowler = i => P[i][1] === "BOWL" || P[i][1] === "AR";

/* ---------- XI helpers (server copy of the phone's best-XI logic) ---------- */
/* batting-slot shape of an XI, in rating points: openers who are not flexible bat out of position from No. 4 down (the engine costs them boundaries and adds risk),
   and a side with no finisher has nobody built for the last overs. Measured in 20-over round robins: each opener past three costs about 4% of matches. */
const isFlexBat = i => !!(ATT(i) && ATT(i).flex);
function xiPen(x) {
  let op = 0, fin = 0; for (const i of x) { if (OPEN.has(nm(i)) && !isFlexBat(i)) op++; if (FINISH.has(nm(i))) fin++; }
  return 8 * Math.max(0, op - 3) + (fin ? 0 : 5);
}
function bestXI(sq, pitch) {
  const isO = i => OS.has(nm(i)), isOp = i => OPEN.has(nm(i)), R = i => P[i][1];
  const pBonus = i => {
    if (!pitch || (R(i) !== "BOWL" && R(i) !== "AR")) return 0;
    const sp = SPIN.has(nm(i));
    if ((pitch === "dry" || pitch === "slow") && sp) return 1.8;
    if ((pitch === "green" || pitch === "red") && !sp) return 1.4;
    return 0;
  };
  const viol = x => 3 * Math.max(0, 1 - x.filter(i => R(i) === "WK").length) + Math.max(0, 2 - x.filter(isOp).length) + 3 * Math.max(0, 5 - x.filter(i => R(i) === "BOWL" || R(i) === "AR").length) + 2 * Math.max(0, 3 - x.filter(i => R(i) === "BOWL").length) + Math.max(0, x.filter(isO).length - 4) + Math.max(0, 3 - x.filter(i => R(i) === "BAT" || R(i) === "WK").length);
  const val = x => x.reduce((a, i) => a + P[i][3] + pBonus(i), 0) - 80 * viol(x) - 2000 * Math.max(0, x.filter(isO).length - 4) - xiPen(x); // never more than 4 overseas, and strongly enforce 5+ bowlers & 1+ keeper; batting slots matter too
  let xi = sq.slice().sort((a, b) => P[b][3] - P[a][3]).slice(0, 11), best = val(xi), imp = true;
  while (imp) { imp = false; const bench = sq.filter(i => !xi.includes(i));
    outer: for (const b of bench) for (let k = 0; k < xi.length; k++) { const y = xi.slice(); y[k] = b; const v = val(y); if (v > best) { xi = y; best = v; imp = true; break outer; } } }
  return xi;
}
const ordKey = i => OPEN.has(nm(i)) ? 0 : ANCHOR.has(nm(i)) ? 1 : P[i][1] === "BAT" && !FINISH.has(nm(i)) ? 1.5 : P[i][1] === "WK" ? 2 : P[i][1] === "AR" && !FINISH.has(nm(i)) ? 3 : FINISH.has(nm(i)) ? 3.5 : 4; // openers first, anchors next, finishers low: nobody starts in a slot that costs him power
const battingOrder = xi => { const x = xi.slice().sort((a, b) => ordKey(a) - ordKey(b) || batSkill(b) - batSkill(a));
  for (let t = 0; t < 11; t++) for (let k = x.length - 1; k > 3; k--) if (batSkill(x[k]) - batSkill(x[k - 1]) >= 7) { const q = x[k]; x[k] = x[k - 1]; x[k - 1] = q; } /* v620: from No. 4 down a much better batter never waits behind a weaker all-rounder */
  return x; };
const isOS = i => OS.has(nm(i));
function fixXI(x, sq) { // a picked XI must have 11 players and at most 4 overseas: swap the weakest extra overseas for the best Indians on the bench without dropping below 5 bowlers
  x = x.slice(0, 11); let os = x.filter(isOS);
  while (os.length > 4) {
    const bwCnt = x.filter(isBowler).length, indBench = sq.filter(i => !x.includes(i) && !isOS(i));
    const hasIndBowl = indBench.some(isBowler);
    const w = os.slice().sort((a, b) => {
      const aKeepBowl = isBowler(a) && bwCnt <= 5 && !hasIndBowl ? 1 : 0;
      const bKeepBowl = isBowler(b) && bwCnt <= 5 && !hasIndBowl ? 1 : 0;
      return aKeepBowl - bKeepBowl || P[a][3] - P[b][3];
    })[0];
    const rp = indBench.slice().sort((a, b) => (P[b][1] === P[w][1]) - (P[a][1] === P[w][1]) || (isBowler(b) === isBowler(w)) - (isBowler(a) === isBowler(w)) || P[b][3] - P[a][3])[0];
    if (rp == null) { x = x.filter(i => i !== w); } else x = x.map(i => i === w ? rp : i);
    os = x.filter(isOS);
  }
  if (x.length < 11) for (const i of bestXI(sq)) { if (x.length >= 11) break; if (!x.includes(i) && (!isOS(i) || x.filter(isOS).length < 4)) x.push(i); }
  return x;
}
function teamXI(T) { if (T.ex) { const xe = (T.xi || []).filter(i => T.sq.includes(i)).slice(0, 11); if (xe.length) return battingOrder(xe); } /* academy / showcase exhibition sides: all eleven play (an all-overseas Young OVS side is allowed) */ const x0 = (T.xi || []).filter(i => T.sq.includes(i)), x = x0.length ? fixXI(x0, T.sq) : x0; if (x.length && T.xo && x.length === x0.length && x.every((i, k) => i === x0[k])) return x; /* the batting order the player arranged */ return battingOrder(x.length ? x : bestXI(T.sq)); }

/* ---------- ball model ---------- */
const BASE = {
  def:  { d: .55, 1: .36, 2: .05, 3: .005, 4: .022, 6: 0, w: .018 },
  neu:  { d: .26, 1: .46, 2: .13, 3: .012, 4: .115, 6: 0, w: .032 },
  agg:  { d: .25, 1: .28, 2: .12, 3: .01, 4: .175, 6: .052, w: .072 },
  hard: { d: .24, 1: .19, 2: .05, 3: .005, 4: .155, 6: .185, w: .105 }
};
// [four, six, wicket, dot] multipliers by delivery, then special matchups by intent
const DMUL = {
  full: [1.5, 1.45, .5, .7], york: [.7, .45, 1.3, 1.1], bounce: [.8, 1, 1.2, 1.1], good: [.80, .84, 1.0, 1], slow: [.95, .85, 1.05, 1], wide: [.95, .6, 1.1, 1.2],
  stock: [.97, .97, 1.2, 1], flight: [1.1, 1.4, 1.25, .9], arm: [.75, .7, 1, 1.15], googly: [1.15, 1, 1.3, .95]
};
const MATCHUP = { // delivery -> intent -> [f4,f6,fw,fd]
  york: { hard: [.8, .6, 1.2, 1], agg: [.85, .7, 1.12, 1], def: [1, 1, .9, 1] },
  bounce: { hard: [1, 1.3, 1.5, 1], def: [1, 1, .8, 1.3], agg: [1.05, 1.1, 1.25, 1], neu: [.9, .9, 1.05, 1.1] },
  slow: { hard: [.8, .7, 1.5, 1.05], neu: [1.15, 1.1, .9, .85], def: [1.2, 1, .8, .9] },
  wide: { agg: [1.15, .85, 1.4, 1], hard: [1, .75, 1.5, 1], def: [.7, .7, .9, 1.3], neu: [.75, .8, .95, 1.2] },
  flight: { hard: [1.1, 1.3, 1.35, 1], def: [.9, .7, .8, 1.1] },
  arm: { hard: [.8, .75, 1.15, 1.05], agg: [.85, .8, 1.1, 1.05] },
  googly: { def: [.9, .9, 1.15, 1.1], hard: [1.1, 1.1, 1.4, 1] }
};
/* field settings: [four, six, wicket, dot, single, two] multipliers; per-intent wicket/boundary overrides */
const FIELDS = ["att", "bal", "def", "death"];
const FIELD = {
  att: { m: [1.34, 1.12, 1.12, .95, .9, .85], hard: [1.3, 1.12, 1.3], agg: [1.38, 1.12, 1.3], def: [1.15, 1, 1.25] },
  bal: { m: [1, 1, 1, 1, 1, 1] },
  def: { m: [.74, .84, .9, .74, 1.5, 1.45], hard: [.66, .78, 1.16], agg: [.64, .76, .95] },
  death: { m: [.64, .74, .93, .7, 1.6, 1.5], hard: [.64, .74, 1], agg: [.62, .74, .95] },
  trap: { m: [1.02, .9, 1.02, 1, 1, 1.05] }, // short-ball trap: deep square leg + fine leg back for the hook
  ring: { m: [.94, 1, 1.02, 1.04, 1, 1] } // off-side ring: six on the off side, leg side open
};
const FNAME = { att: "attacking field", bal: "balanced field", def: "defensive field", death: "spread-out field", trap: "short-ball trap", ring: "off-side ring" };
const TB = (m, inn) => m.fc ? 5994 : (inn && inn.so ? 1 : m.ov) * 6; /* v317 first-class: no overs limit per innings (the clock ends it) */

/* ---------- realism: batter strengths & weaknesses, bowler specialities, pitch & dew ---------- */
const TRAIT = { // batter: [strength, weakness]
  "Virat Kohli": ["pace", "wideW"], "AB de Villiers": ["york", "slowW"], "Chris Gayle": ["pow", "paceW"], "Rohit Sharma": ["short", "paceW"], "Suryakumar Yadav": ["wide", "slowW"],
  "MS Dhoni": ["york", "spinW"], "Jos Buttler": ["pace", "spinW"], "David Warner": ["wide", "slowW"], "KL Rahul": ["pace", "slowW"], "Shikhar Dhawan": ["wide", "shortW"],
  "Rishabh Pant": ["spin", "wideW"], "Hardik Pandya": ["pow", "shortW"], "Kieron Pollard": ["pow", "spinW"], "Andre Russell": ["short", "yorkW"], "Shreyas Iyer": ["spin", "shortW"],
  "Sanju Samson": ["pow", "wideW"], "Faf du Plessis": ["pace", "spinW"], "Ruturaj Gaikwad": ["wide", "shortW"], "Suresh Raina": ["spin", "shortW"], "Yuvraj Singh": ["pow", "spinW"],
  "Virender Sehwag": ["wide", "paceW"], "Sachin Tendulkar": ["pace", "slowW"], "Rahul Dravid": ["pace", "slowW"], "Gautam Gambhir": ["spin", "shortW"], "Shubman Gill": ["pace", "slowW"],
  "Yashasvi Jaiswal": ["pace", "spinW"], "Ishan Kishan": ["pace", "spinW"], "Quinton de Kock": ["pace", "spinW"], "Tilak Varma": ["spin", "shortW"], "Rinku Singh": ["york", "spinW"],
  "Glenn Maxwell": ["spin", "shortW"], "Ben Stokes": ["pace", "spinW"], "Heinrich Klaasen": ["spin", "paceW"], "Travis Head": ["pace", "spinW"], "Abhishek Sharma": ["pow", "slowW"],
  "Nicholas Pooran": ["spin", "paceW"], "Marcus Stoinis": ["pow", "spinW"], "Kane Williamson": ["spin", "yorkW"], "Brendon McCullum": ["pace", "spinW"], "Matthew Hayden": ["pace", "spinW"],
  "Adam Gilchrist": ["pace", "spinW"], "Shane Watson": ["pace", "spinW"], "Jacques Kallis": ["pace", "yorkW"], "Dinesh Karthik": ["york", "paceW"], "Tim David": ["pow", "spinW"],
  "Phil Salt": ["pace", "slowW"], "Liam Livingstone": ["pow", "yorkW"], "Jonny Bairstow": ["pace", "spinW"], "Ravindra Jadeja": ["york", "shortW"], "Sunil Narine": ["pow", "shortW"],
  "Ajinkya Rahane": ["wide", "slowW"], "Robin Uthappa": ["pace", "spinW"], "Shivam Dube": ["spin", "shortW"], "Venkatesh Iyer": ["pace", "spinW"], "Devdutt Padikkal": ["wide", "slowW"],
  "Rajat Patidar": ["spin", "paceW"], "Prithvi Shaw": ["pace", "shortW"], "Ambati Rayudu": ["spin", "shortW"], "Michael Hussey": ["spin", "paceW"], "Shimron Hetmyer": ["pow", "shortW"],
  "Mitchell Marsh": ["pow", "spinW"], "Axar Patel": ["spin", "shortW"], "Krunal Pandya": ["spin", "shortW"], "Rahul Tewatia": ["pow", "yorkW"], "Pat Cummins": ["pow", "yorkW"],
  "Steve Smith": ["spin", "yorkW"], "Hashim Amla": ["pace", "shortW"], "Kevin Pietersen": ["spin", "slowW"], "Andrew Symonds": ["pow", "yorkW"], "Yusuf Pathan": ["spin", "shortW"],
  "Devon Conway": ["spin", "shortW"], "Rachin Ravindra": ["pace", "slowW"], "Daryl Mitchell": ["spin", "yorkW"], "Will Jacks": ["pow", "spinW"], "Cameron Green": ["pace", "spinW"],
  "Harry Brook": ["pace", "spinW"], "Tristan Stubbs": ["pow", "slowW"], "Jake Fraser-McGurk": ["pow", "slowW"], "Shashank Singh": ["pace", "yorkW"], "Ashutosh Sharma": ["pow", "shortW"],
  "Sai Sudharsan": ["spin", "shortW"], "Nitish Kumar Reddy": ["pow", "slowW"], "Mahela Jayawardene": ["spin", "shortW"], "Kumar Sangakkara": ["pace", "yorkW"], "Ricky Ponting": ["short", "spinW"],
  "Sanath Jayasuriya": ["wide", "slowW"], "Shaun Marsh": ["pace", "spinW"], "Lendl Simmons": ["pace", "spinW"], "Chris Lynn": ["pow", "spinW"], "Aaron Finch": ["pace", "yorkW"], "Ross Taylor": ["spin", "yorkW"]
};
const SPEC = { // bowler: speciality delivery (+ "n" = swings the new ball)
  "Jasprit Bumrah": "york", "Lasith Malinga": "york", "T Natarajan": "york", "Arshdeep Singh": "york n", "Matheesha Pathirana": "york", "Mitchell Starc": "york n", "Kagiso Rabada": "york",
  "Jofra Archer": "bounce", "Umran Malik": "bounce", "Mark Wood": "bounce", "Anrich Nortje": "bounce", "Mayank Yadav": "bounce", "Lockie Ferguson": "bounce", "Shaun Tait": "bounce", "Brett Lee": "bounce",
  "Prasidh Krishna": "bounce", "Avesh Khan": "bounce", "Andre Russell": "bounce", "Hardik Pandya": "bounce", "Marco Jansen": "bounce", "Harshit Rana": "bounce",
  "Dwayne Bravo": "slow", "Harshal Patel": "slow", "Mohit Sharma": "slow", "Mustafizur Rahman": "slow", "Shardul Thakur": "slow", "Kieron Pollard": "slow", "Sam Curran": "slow n",
  "Pat Cummins": "good", "Dale Steyn": "good n", "Bhuvneshwar Kumar": "good n", "Trent Boult": "good n", "Deepak Chahar": "good n", "Mohammed Siraj": "good n", "Mohammed Shami": "good n",
  "Josh Hazlewood": "good", "Glenn McGrath": "good", "Zaheer Khan": "good n", "Ashish Nehra": "good n", "Sandeep Sharma": "good n", "Umesh Yadav": "good n", "Ishant Sharma": "good",
  "Rashid Khan": "googly", "Kuldeep Yadav": "googly", "Yuzvendra Chahal": "flight", "Sunil Narine": "arm", "Varun Chakravarthy": "googly", "R Ashwin": "arm", "Ravindra Jadeja": "arm",
  "Axar Patel": "arm", "Muttiah Muralitharan": "googly", "Shane Warne": "flight", "Anil Kumble": "arm", "Harbhajan Singh": "flight", "Ravi Bishnoi": "googly", "Wanindu Hasaranga": "googly",
  "Noor Ahmad": "googly", "Amit Mishra": "flight", "Piyush Chawla": "googly", "Washington Sundar": "arm", "Krunal Pandya": "arm", "Shakib Al Hasan": "arm", "Adam Zampa": "flight",
  "Mitchell Santner": "arm", "Maheesh Theekshana": "arm", "Mujeeb Ur Rahman": "googly", "Adil Rashid": "googly", "Tabraiz Shamsi": "googly",
  "Imran Tahir": "googly", "Morne Morkel": "bounce", "Mitchell Johnson": "bounce", "Shaun Pollock": "good n", "Irfan Pathan": "good n",
  "Daniel Vettori": "flight", "Shane Watson": "slow n", "Chris Morris": "york", "James Faulkner": "slow", "Doug Bollinger": "good n",
  "Dirk Nannes": "bounce n", "Pragyan Ojha": "flight", "RP Singh": "good n", "Praveen Kumar": "good n", "Mitchell McClenaghan": "bounce"
};
/* when each bowler really bowls in an IPL innings: share of his overs in the powerplay / middle overs / death (from how captains use them) */
const BPH = (() => { const T = {}, add = (str, pp, mid, dth) => str.split(";").forEach(n => T[n] = [pp, mid, dth]);
  // new-ball swing & seam: the powerplay men
  add("Deepak Chahar;Praveen Kumar;Jason Behrendorff;Khaleel Ahmed;Dhawal Kulkarni;Umesh Yadav;Trent Boult", .70, .18, .12);
  add("Josh Hazlewood;Ishant Sharma;David Willey;Chris Woakes;Irfan Pathan;Glenn McGrath;Shaun Pollock;Mohammed Siraj;Marco Jansen;Doug Bollinger", .58, .27, .15);
  add("Mohammed Shami;Zaheer Khan;Dale Steyn;Tim Southee;Reece Topley;Dirk Nannes;RP Singh;Shaheen Afridi;Sandeep Sharma;Ashish Nehra;Mohsin Khan;Morne Morkel", .52, .23, .25);
  add("Bhuvneshwar Kumar;Arshdeep Singh;Mitchell Starc;Sam Curran;Mukesh Kumar;Tushar Deshpande;Kagiso Rabada;Pat Cummins;Jofra Archer", .42, .18, .40);
  // death specialists
  add("Jasprit Bumrah;Lasith Malinga;Mustafizur Rahman;Chris Morris;Jaydev Unadkat;Akash Madhwal;Yash Thakur;Andre Russell", .25, .22, .53);
  add("T Natarajan;Matheesha Pathirana;Harshal Patel;Dwayne Bravo;Mohit Sharma;James Faulkner;Romario Shepherd;Kieron Pollard", .08, .32, .60);
  // middle-overs enforcers & change bowlers
  add("Umran Malik;Mayank Yadav;Lockie Ferguson;Mark Wood;Shaun Tait;Gerald Coetzee", .18, .62, .20);
  add("Hardik Pandya;Shardul Thakur;Avesh Khan;Prasidh Krishna;Anrich Nortje;Brett Lee;Mitchell Johnson;Mitchell McClenaghan;Harshit Rana;Shane Watson;Ben Stokes;Jason Holder;Cameron Green", .38, .37, .25);
  add("Mitchell Marsh;Marcus Stoinis;Jacques Kallis;Albie Morkel;Thisara Perera;Daniel Christian", .20, .50, .30);
  // spinners
  add("Washington Sundar;Maheesh Theekshana;Mujeeb Ur Rahman;Glenn Maxwell;Moeen Ali", .45, .52, .03);
  add("R Ashwin;Axar Patel;Krunal Pandya;Anil Kumble;Harbhajan Singh;Mitchell Santner;Shakib Al Hasan;Daniel Vettori", .30, .64, .06);
  add("Ravindra Jadeja;Kuldeep Yadav;Amit Mishra;Pragyan Ojha;Noor Ahmad;Ravi Bishnoi;Yuzvendra Chahal;Imran Tahir;Adam Zampa;Shane Warne;Wanindu Hasaranga;Piyush Chawla;Muttiah Muralitharan;Rahul Tewatia;Yuvraj Singh;Suresh Raina", .10, .80, .10);
  add("Rashid Khan;Varun Chakravarthy", .12, .66, .22);
  add("Sunil Narine", .25, .45, .30);
  return T; })();
/* phase shares for anyone not in the table, from what kind of bowler he is */
const phaseShare = i => { const n = nm(i); if (BPH[n]) return BPH[n]; if (isSpin(i)) return [.18, .74, .08]; const k = paceKind(i), sp = SPEC[n] || "";
  if (k === "swing" || sp.includes("n")) return [.55, .22, .23]; if (sp.startsWith("york") || sp.startsWith("slow")) return [.25, .25, .50]; if (k === "fast" || sp.startsWith("bounce")) return [.30, .50, .20];
  return P[i] && P[i][1] === "AR" ? [.22, .55, .23] : [.40, .30, .30]; };
/* batting roles: openers, anchors and finishers are at their best in their usual spot, and lose some power out of it */
const FINISH = new Set(["MS Dhoni", "Andre Russell", "Kieron Pollard", "Rinku Singh", "Hardik Pandya", "Dinesh Karthik", "Tim David", "Shimron Hetmyer", "Rahul Tewatia", "David Miller", "Liam Livingstone", "Marcus Stoinis", "Shivam Dube", "Ravindra Jadeja", "Axar Patel", "Romario Shepherd", "Sherfane Rutherford", "Abdul Samad", "Shahrukh Khan", "Nicholas Pooran", "Heinrich Klaasen", "Glenn Maxwell", "Krunal Pandya", "Dwayne Bravo", "Albie Morkel", "Yuvraj Singh"]);
const ANCHOR = new Set(["Virat Kohli", "Kane Williamson", "Rahul Dravid", "KL Rahul", "Ruturaj Gaikwad", "Shubman Gill", "Ajinkya Rahane", "Sai Sudharsan", "Michael Hussey", "Faf du Plessis", "Sachin Tendulkar", "Gautam Gambhir"]);
const roleOf = i => OPEN.has(nm(i)) ? "open" : FINISH.has(nm(i)) ? "fin" : ANCHOR.has(nm(i)) ? "anc" : "";
function roleMul(m, inn, bat) { // [boundary, wicket] factor for batting in or out of his usual position
  const B = inn.bt[bat], pos = B && B.pos, r = roleOf(bat); if (!pos || inn.so) return [1, 1]; if (ATT(bat).flex) return [1.03, .98]; /* a utility player is at home in any slot */ if (!r) return [1, 1];
  const balls = TB(m, inn), pp = inn.B < balls * .3, death = inn.B >= balls * .8;
  if (r === "open") return pos >= 4 ? [.78, 1.25] /* opener sent down the order: loses his rhythm */ : pp ? [1.05, .97] : [1, 1];
  if (r === "fin") return pos <= 3 ? (pp ? [.75, 1.3] : [.82, 1.2]) /* finisher made to open: new ball troubles him */ : death ? [1.08, .96] : [1, 1];
  if (r === "anc") return pos >= 6 ? [.84, 1.15] : death ? [.92, 1.02] : [1, .97];
  return [1, 1];
}
/* fielding: great fielders take more catches and save boundaries; slow ones drop chances and give away overthrows */
const GREATF = new Set(["Ravindra Jadeja", "AB de Villiers", "Kieron Pollard", "Suresh Raina", "Virat Kohli", "Glenn Maxwell", "Faf du Plessis", "David Miller", "Rinku Singh", "Hardik Pandya", "Ravi Bishnoi", "Riyan Parag", "Axar Patel", "Shreyas Iyer", "Tilak Varma", "Shubman Gill", "Andre Russell", "Dwayne Bravo", "Mitchell Marsh", "Marcus Stoinis", "Ben Stokes", "Tim David", "Yuvraj Singh", "Jonty Rhodes", "Shikhar Dhawan", "Deepak Hooda", "Washington Sundar", "Abhishek Sharma"]);
const SLOWF = new Set(["Muttiah Muralitharan", "Ishant Sharma", "Chris Gayle", "Amit Mishra", "Harbhajan Singh", "Zaheer Khan", "Mohammed Siraj", "Umesh Yadav", "Piyush Chawla", "Imran Tahir", "Lasith Malinga", "Matthew Hayden", "Sachin Tendulkar", "Rahul Dravid", "Anil Kumble", "Ashish Nehra", "Mohammed Shami"]);
function fieldSubAvg(inn) {
  if (!inn._fsa) {
    const bx = (inn && inn.bx) || [], n = Math.max(1, bx.length);
    let cat = 0, agi = 0, arm = 0, div = 0;
    for (const i of bx) { const fs = getSubStats(i).fld; cat += fs.cat; agi += fs.agi; arm += fs.arm; div += fs.div; }
    inn._fsa = { cat: cat / n, agi: agi / n, arm: arm / n, div: div / n };
  }
  return inn._fsa;
}
function fieldQ(inn) { // -3 (butter-fingers) .. +4 (gun fielding side), driven by 4-pack fielding sub-stats
  if (inn.fq == null) {
    const fa = fieldSubAvg(inn);
    const avg = 0.35 * fa.cat + 0.25 * fa.agi + 0.20 * fa.arm + 0.20 * fa.div;
    inn.fq = clamp(Math.round(((avg - 75) / 3.5) * 10) / 10, -3, 4);
  }
  return inn.fq;
}
const dropP = inn => { const fa = fieldSubAvg(inn); return clamp(.13 - ((fa.cat - 75) / 3.5) * .022, .035, .21); };
const saveP = inn => { const fa = fieldSubAvg(inn); return clamp((((fa.agi + fa.div) * 0.5 - 73) / 3.5) * .026, 0, .12); };
/* v579 fielding that matters: the catcher's own hands, a real keeper or a stand-in */
const keeperQ = inn => { const wk0 = (inn.bx || []).find(i => P[i][1] === "WK"); if (wk0 == null) return { kq: 52, noWK: true }; const f = getSubStats(wk0).fld; return { kq: 0.65 * f.cat + 0.35 * f.div, noWK: false, wk: wk0 }; };
const catchDropP = (inn, ct) => { const team = dropP(inn); if (ct == null || !P[ct]) return team; const own = clamp(.13 - ((getSubStats(ct).fld.cat - 75) / 3.5) * .022, .03, .26); return .25 * team + .75 * own; };
const pickCatcher = (inn, bowl) => { const fld = (inn.bx || []).filter(i => i !== bowl), wk = fld.find(i => P[i][1] === "WK"), out = fld.filter(i => i !== wk); return out.length ? out[Math.floor(rnd() * out.length)] : fld.length ? fld[0] : bowl; };
const throwP = inn => { const fa = fieldSubAvg(inn); return clamp(-((fa.arm - 75) / 3.5) * .012, 0, .045); };
/* real IPL career style (approx.): batters [strike rate, average], bowlers [economy, balls per wicket] */
const BSTY = { "Virat Kohli": [132, 39], "AB de Villiers": [152, 40], "Chris Gayle": [149, 39], "Rohit Sharma": [131, 29], "Suryakumar Yadav": [150, 32], "MS Dhoni": [137, 39], "KL Rahul": [135, 45],
  "Jos Buttler": [149, 39], "Rishabh Pant": [148, 35], "Rinku Singh": [145, 30], "Hardik Pandya": [145, 29], "Shubman Gill": [135, 38], "Heinrich Klaasen": [170, 38], "Travis Head": [170, 32],
  "Andre Russell": [174, 29], "David Warner": [140, 41], "Shikhar Dhawan": [127, 35], "Faf du Plessis": [134, 36], "Ruturaj Gaikwad": [137, 41], "Sanju Samson": [139, 30], "Yashasvi Jaiswal": [150, 32],
  "Ishan Kishan": [135, 29], "Quinton de Kock": [134, 31], "Suresh Raina": [137, 32], "Shreyas Iyer": [127, 32], "Glenn Maxwell": [156, 24], "Kieron Pollard": [147, 29], "Nicholas Pooran": [165, 33],
  "Abhishek Sharma": [170, 26], "Sunil Narine": [165, 17], "Tilak Varma": [145, 38], "Virender Sehwag": [155, 27], "Sachin Tendulkar": [120, 34], "Gautam Gambhir": [124, 31], "Ajinkya Rahane": [123, 30],
  "Ambati Rayudu": [127, 28], "Dinesh Karthik": [135, 26], "Shimron Hetmyer": [152, 30], "Tim David": [170, 31], "Liam Livingstone": [158, 27], "Marcus Stoinis": [141, 27], "Shivam Dube": [140, 31],
  "Ravindra Jadeja": [128, 27], "Yuvraj Singh": [130, 24], "Shane Watson": [137, 31], "Brendon McCullum": [119, 27], "Matthew Hayden": [137, 36], "Adam Gilchrist": [138, 27], "Kane Williamson": [125, 36],
  "Prithvi Shaw": [147, 24], "Devdutt Padikkal": [124, 26], "Venkatesh Iyer": [137, 30], "Rajat Patidar": [155, 30], "Phil Salt": [175, 32], "Axar Patel": [131, 22], "Michael Hussey": [122, 38],
  "Jonny Bairstow": [142, 35], "Ben Stokes": [134, 23], "Mitchell Marsh": [133, 21], "Jacques Kallis": [110, 28], "Rahul Dravid": [115, 28], "Robin Uthappa": [130, 27], "Sai Sudharsan": [138, 47], "David Miller": [139, 36],
  "Steve Smith": [128, 35], "Hashim Amla": [142, 44], "Kevin Pietersen": [135, 36], "Andrew Symonds": [130, 36], "Yusuf Pathan": [143, 29], "JP Duminy": [124, 40], "Lendl Simmons": [127, 40], "Chris Lynn": [141, 34],
  "Aaron Finch": [128, 26], "Ross Taylor": [124, 25], "Aiden Markram": [130, 30], "Harry Brook": [145, 28], "Devon Conway": [141, 46], "Rachin Ravindra": [144, 28], "Daryl Mitchell": [140, 33], "Moeen Ali": [143, 24],
  "Will Jacks": [162, 32], "Cameron Green": [154, 42], "Jake Fraser-McGurk": [215, 32], "Tristan Stubbs": [168, 42], "Shashank Singh": [164, 44], "Ashutosh Sharma": [167, 29], "Nitish Kumar Reddy": [143, 33],
  "Mahela Jayawardene": [123, 29], "Kumar Sangakkara": [121, 26], "Ricky Ponting": [108, 22], "Sanath Jayasuriya": [144, 28], "Shaun Marsh": [133, 40], "Dwayne Smith": [135, 28], "Chris Morris": [155, 23],
  "Dwayne Bravo": [130, 23], "Shakib Al Hasan": [125, 20], "Irfan Pathan": [120, 22], "Shaun Pollock": [132, 24] };
const WSTY = { "Jasprit Bumrah": [7.3, 19], "Rashid Khan": [6.8, 20], "Sunil Narine": [6.7, 24], "Yuzvendra Chahal": [7.8, 17], "Lasith Malinga": [7.1, 17], "Kuldeep Yadav": [8.0, 19], "Mohammed Siraj": [8.6, 21],
  "Arshdeep Singh": [8.7, 18], "Bhuvneshwar Kumar": [7.6, 21], "Ravindra Jadeja": [7.6, 30], "R Ashwin": [7.1, 27], "Harbhajan Singh": [7.1, 26], "Amit Mishra": [7.4, 20], "Trent Boult": [8.3, 20],
  "Dale Steyn": [6.9, 22], "Mitchell Starc": [8.2, 18], "Pat Cummins": [8.6, 23], "Mohammed Shami": [8.4, 19], "Josh Hazlewood": [8.1, 19], "Kagiso Rabada": [8.4, 15], "Jofra Archer": [7.4, 19],
  "Dwayne Bravo": [8.4, 17], "Axar Patel": [7.3, 30], "Varun Chakravarthy": [7.6, 19], "Avesh Khan": [9.0, 20], "Harshal Patel": [8.7, 16], "T Natarajan": [8.6, 21], "Matheesha Pathirana": [8.0, 16],
  "Anrich Nortje": [8.9, 22], "Umran Malik": [9.4, 17], "Ravi Bishnoi": [7.4, 26], "Wanindu Hasaranga": [8.1, 17], "Mohit Sharma": [8.5, 18], "Sandeep Sharma": [8.0, 26], "Deepak Chahar": [8.0, 25],
  "Andre Russell": [9.3, 19], "Hardik Pandya": [9.0, 27], "Washington Sundar": [7.3, 40], "Krunal Pandya": [7.3, 40], "Piyush Chawla": [7.9, 22], "Zaheer Khan": [7.6, 23], "Ashish Nehra": [7.8, 20],
  "Anil Kumble": [6.6, 21], "Shane Warne": [7.3, 24], "Muttiah Muralitharan": [6.7, 20], "Lockie Ferguson": [8.9, 22], "Mustafizur Rahman": [8.1, 21], "Shardul Thakur": [9.2, 20], "Prasidh Krishna": [8.9, 24],
  "Sam Curran": [9.2, 21], "Marco Jansen": [9.0, 30], "Noor Ahmad": [7.6, 20], "Brett Lee": [7.8, 28], "Glenn McGrath": [6.6, 30],
  "Imran Tahir": [7.7, 16], "Morne Morkel": [7.7, 21], "Mitchell Johnson": [8.3, 20], "Shaun Pollock": [6.6, 22], "Daniel Vettori": [6.8, 26], "Shane Watson": [7.9, 23], "Jacques Kallis": [7.9, 28],
  "Irfan Pathan": [7.8, 26], "Praveen Kumar": [7.7, 28], "RP Singh": [7.9, 20], "Pragyan Ojha": [7.4, 22], "Chris Morris": [8.0, 17], "James Faulkner": [8.7, 19], "Mitchell McClenaghan": [8.5, 18],
  "Doug Bollinger": [7.2, 16], "Dirk Nannes": [7.3, 21], "Shaun Tait": [8.2, 17], "Mark Wood": [8.2, 15], "Mayank Yadav": [7.0, 13], "Harshit Rana": [8.8, 15], "Adil Rashid": [7.6, 20],
  "Tabraiz Shamsi": [7.8, 19], "Maheesh Theekshana": [7.7, 22], "Mitchell Santner": [7.0, 25], "Adam Zampa": [7.8, 17], "Shakib Al Hasan": [7.4, 25], "Kieron Pollard": [8.8, 24], "Ben Stokes": [8.6, 26],
  "Cameron Green": [8.8, 26], "Mitchell Marsh": [8.5, 22], "Marcus Stoinis": [9.2, 24] };
function styleMul(bat, bowl) { // [boundary, wicket, singles] multipliers from how the player really plays
  const b = BSTY[nm(bat)], w = WSTY[nm(bowl)]; let f = 1, fw = 1, f1 = 1;
  if (b) { const sr = b[0] / 140, av = b[1] / 32; f *= Math.pow(sr, 1.55); f1 *= Math.pow(sr, .35); fw *= Math.pow(1 / av, 1.05) * Math.pow(sr, .85); }
  if (w) { const ec = w[0] / 8.2, ws = 20 / w[1]; f *= Math.pow(ec, 1.45); f1 *= Math.pow(ec, .4); fw *= Math.pow(ws, .95); }
  return [f, fw, f1];
}
const hashN = t => { let h = 7; for (let k = 0; k < t.length; k++) h = (h * 31 + t.charCodeAt(k)) >>> 0; return h; };
function traits(i) { // [strength, weakness] for any batter (famous ones by hand, the rest from a stable hash)
  const n = nm(i); if (TRAIT[n]) return TRAIT[n];
  const h = hashN(n), S = ["pace", "spin", "short", "wide", "pow", "slow", "york"], W = ["spinW", "shortW", "slowW", "wideW", "yorkW", "paceW"];
  let s = S[h % S.length], w = W[(h >>> 5) % W.length]; if (w === s + "W") w = W[((h >>> 5) + 1) % W.length];
  return [s, w];
}
function special(i) { // { d: delivery, n: swings the new ball } or null
  const n = nm(i), v = SPEC[n]; if (v) { const [d, f] = v.split(" "); return { d, n: f === "n" }; }
  if (!isBowler(i) || bowlSkill(i) < 85) return null;
  return { d: isSpin(i) ? "stock" : "good", n: false };
}
const PITCH = {
  flat: "Flat belter — true pace and carry, a run-fest for batters",
  green: "Live green top — seam, extra bounce, and early movement for the quicks",
  dry: "Dry, dusty turner — sun-baked cracks, spinners will rip it",
  red: "Hard red-soil strip — steep bounce, extra carry, and true strokeplay",
  slow: "Black-soil two-paced track — balls grip, hold up, and reward cutters & spin",
  bal: "Sporting cricket pitch — balanced contest for bat and ball"
};
const famOfDel = (eff, sp) => ({ short: eff === "bounce", spin: sp, pace: !sp && eff !== "slow", wide: eff === "wide", york: eff === "york", slow: eff === "slow" || eff === "flight", pow: true });
/* extra [four, six, wicket, dot] multipliers from traits, speciality, pitch, nerves, pressure, line and field; also returns the reasons */
function realMul(m, inn, bat, bowl, intent, del, eff, ln) {
  const a = [1, 1, 1, 1], why = [], mul = (x, k) => { for (let j = 0; j < 4; j++) a[j] *= x[j]; if (k) why.push(k); };
  const sp = isSpin(bowl), [ts, tw] = traits(bat), f = famOfDel(eff, sp), S = special(bowl), B = inn.bt[bat] || { b: 0, r: 0 };
  const balls = TB(m, inn), pp = !inn.so && inn.B < balls * .3;
  const SH = m.ov <= 10, SETL = SH ? 3 : 4, SETB = SH ? 6 : 10, ZONE = SH ? 9 : 15, ZONE2 = SH ? 14 : 20; // short games: batters get in quicker, bowlers bowl in short hot spells
  if (SH) mul([1.08, 1.08, 1.06, .98], null); // 10-over cricket runs hotter than 20-over
  if (SH) { const BW = inn.bw[bowl]; if (!BW || BW.b < 6) mul([.94, .92, 1.1, 1.03], "HS"); else if (BW.b >= 9) mul([1.05, 1.05, .93, .97], null); } // a bowler's first over is his sharpest; the second, the batters have worked him out
  if (f[ts]) mul(ts === "short" ? [1.25, 1.4, .8, 1] : ts === "spin" ? [1.2, 1.2, .8, .95] : ts === "pace" ? [1.12, 1.12, .88, 1] : ts === "wide" ? [1.35, 1.2, .85, .9] : ts === "york" ? [1.3, 1.4, .8, .95] : ts === "slow" ? [1.25, 1.25, .8, 1] : [1, 1.2, 1, 1], ts === "pow" ? null : "S:" + ts);
  const dfBat = DEV_FX.players && DEV_FX.players[bat], dfBowl = DEV_FX.players && DEV_FX.players[bowl];
  const w0 = tw.slice(0, -1);
  const applyW = (arr, tag) => {
    if (dfBat && dfBat.curedWeak) mul([1 - (1 - arr[0]) * .35, 1 - (1 - arr[1]) * .35, 1 + (arr[2] - 1) * .35, 1 + (arr[3] - 1) * .35], null);
    else mul(arr, tag);
  };
  if (w0 === "pace") { if (!sp && pp && eff !== "slow") applyW([.9, .9, 1.25, 1.05], "W:pace"); }
  else if (f[w0]) applyW(w0 === "short" ? [.82, .78, 1.3, 1.05] : w0 === "spin" ? [.87, .87, 1.25 * (eff === "googly" ? 1.1 : 1), 1.08] : w0 === "wide" ? [.87, 1, 1.3, 1] : w0 === "york" ? [1, 1, 1.28, 1.05] : [.87, .87, 1.28, 1.05], "W:" + w0);
  if (dfBat && dfBat.drills) {
    const ph = dfBat.drills.power_hitting || 0, sr = dfBat.drills.spin_reading || 0;
    if (ph > 0 && (intent === "agg" || intent === "hard")) mul([1 + ph * .014, 1 + ph * .020, 1, 1], null);
    if (sr > 0 && sp) mul([1 + sr * .015, 1 + sr * .015, 1 - sr * .015, 1 - sr * .010], null);
  }
  if (dfBowl && dfBowl.drills) {
    const yk = dfBowl.drills.yorker_accuracy || 0, sb = dfBowl.drills.slower_ball || 0;
    if (yk > 0 && eff === "york") mul([1 - yk * .018, 1 - yk * .020, 1 + yk * .018, 1 + yk * .012], null);
    if (sb > 0 && (eff === "slow" || eff === "cut")) mul([1 - sb * .016, 1 - sb * .018, 1 + sb * .018, 1 + sb * .010], null);
  }
  {
    const tmBat = DEV_FX.teams && DEV_FX.teams[inn.bat], tmBowl = DEV_FX.teams && DEV_FX.teams[inn.bowl];
    const motB = (dfBat && dfBat.motivation != null ? dfBat.motivation : 72) + (tmBat && tmBat.loyal && tmBat.loyal.includes(bat) ? 6 : 0);
    const motW = (dfBowl && dfBowl.motivation != null ? dfBowl.motivation : 72) + (tmBowl && tmBowl.loyal && tmBowl.loyal.includes(bowl) ? 6 : 0);
    if (motB >= 85) mul([1.02, 1.02, .97, .99], null); else if (motB < 45) mul([.97, .97, 1.04, 1.02], null);
    if (motW >= 85) mul([.98, .98, 1.03, 1.01], null); else if (motW < 45) mul([1.03, 1.03, .96, .98], null);
    const sfxBat = (tmBat && tmBat.staffFx) || null, sfxBowl = (tmBowl && tmBowl.staffFx) || null;
    if (tmBat && tmBat.staff && tmBat.staff.bat) {
      const bm = (sfxBat && sfxBat.batScale) ? sfxBat.batScale : 1;
      const ppBoost = (sfxBat && sfxBat.ppBat && !inn.so && inn.B < TB(m, inn) * 0.3) ? 1.012 : 1;
      const wktProt = (sfxBat && sfxBat.wktProt) ? sfxBat.wktProt : 0.98;
      mul([1 + 0.018 * bm * ppBoost, 1 + 0.020 * bm * ppBoost, wktProt, 0.99], null);
    }
    if (tmBowl && tmBowl.staff && tmBowl.staff.bowl) {
      const wm = (sfxBowl && sfxBowl.bowlScale) ? sfxBowl.bowlScale : 1;
      const specBoost = ((sfxBowl && sfxBowl.deathSpec && (inn.so || inn.B >= TB(m, inn) * 0.78) && (eff === "york" || eff === "slow"))
        || (sfxBowl && sfxBowl.swingSpec && !sp && inn.B < TB(m, inn) * 0.32)
        || (sfxBowl && sfxBowl.spinSpec && sp)) ? 1.015 : 1;
      mul([1 - 0.015 * wm, 1 - 0.015 * wm, 1 + 0.020 * wm * specBoost, 1 + 0.010 * wm], null);
    }
    if (tmBowl && tmBowl.staff && tmBowl.staff.fld) {
      const fm = (sfxBowl && sfxBowl.fldScale) ? sfxBowl.fldScale : 1;
      const cBoost = (sfxBowl && sfxBowl.catchBonus) ? sfxBowl.catchBonus : 1;
      mul([1 - 0.018 * fm, 1 - 0.010 * fm, 1 + 0.028 * fm * cBoost, 1 + 0.015 * fm], null); /* v454+: Profiled Fielding Coach */
    }
    if (tmBat && tmBat.staff && tmBat.staff.str && inn.B >= TB(m, inn) * .65) {
      const sm = (sfxBat && sfxBat.strLateScale) ? sfxBat.strLateScale : 1;
      mul([1 + 0.015 * sm, 1 + 0.020 * sm, 1 - 0.015 * sm, 0.99], null); /* v454+: Profiled Strength Coach late-innings stamina */
    }
  }
  if (S && S.d === eff) mul([.87, .82, 1.2, 1.04], "SP");
  { const cf = condF(m, inn); if (!sp && (S && S.n || paceKind(bowl) === "swing") && cf.sw > .05 && (eff === "good" || eff === "york" || eff === "wide" || eff === "full")) mul([1 - .05 * cf.sw, 1 - .05 * cf.sw, 1 + .11 * cf.sw, 1 + .03 * cf.sw], cf.sw > .5 ? "SW" : null); // the new ball swings: gone after a few overs (longer under cloud)
    if (sp && cf.wear > .05) mul([1 - .1 * cf.wear, 1 - .12 * cf.wear, 1 + .28 * cf.wear, 1 + .06 * cf.wear], cf.wear > .2 ? "P:wear" : null); } // a wearing pitch: spin bites more as the match goes on
  const pt = m.pitch || "bal";
  if (pt === "flat") mul([1.12, 1.15, .88, .95], "P:flat");
  else if (pt === "green") mul(sp ? [1.05, 1.06, .88, .97] : (eff === "good" || eff === "full" || eff === "york" || eff === "wide") ? [.82, .79, 1.35, 1.09] : [.90, .88, 1.20, 1.05], "P:green"); /* v364: a green top: the quick bowler hitting a length finds the edge */ /* v361: a green top gives a spinner little: no turn, the ball skids on (spin out-bowled pace on seamers' pitches) */
  else if (pt === "dry") mul(sp ? [.9, .9, 1.18, 1.04] : eff === "slow" ? [.95, .95, 1.1, 1] : [1, 1, 1, 1], sp ? "P:dry" : null);
  else if (pt === "red") mul(sp ? [.96, 1.04, 1.10, .98] : (eff === "bounce" || eff === "good") ? [1.04, 1.08, 1.12, .98] : [1.06, 1.08, .96, .97], "P:red");
  else if (pt === "slow") mul(sp ? [.88, .85, 1.16, 1.06] : (eff === "slow" || eff === "york") ? [.86, .82, 1.20, 1.07] : [.94, .90, 1.08, 1.04], (sp || eff === "slow") ? "P:slow" : null);
  { /* v364: a good length is the hardest ball to score off in T20 (more dots, fewer boundaries); it used to go for about as much as a half-volley */
    const ayL = m.tac && m.ch && m.ch.ay != null && isFinite(m.ch.ay) ? +m.ch.ay : null;
    if (ayL != null && eff !== "wide" && (sp ? (ayL >= .30 && ayL < .46) : (ayL >= .35 && ayL < .62))) mul(sp ? [.95, .93, 1.04, 1.05] : [.91, .88, 1.06, 1.07], null);
    else if (ayL != null && eff !== "wide" && (sp ? (ayL >= .16 && ayL < .30) : (ayL >= .15 && ayL < .35))) mul(sp ? [1.07, 1.1, .96, .95] : [1.16, 1.22, .93, .9], null); /* the half-volley: there to be hit */ }
  if (m.dew && m.cur % 2 === 1 && sp) mul(inn.bchg ? (m.pitch === "green" ? [1.06, 1.06, .91, .98] : [1.03, 1.03, .95, .99]) : [1.08, 1.08, .88, .97], "P:dew"); /* v455: balanced dew impact so batting first stays ~50/50 */
  /* v455: Set-batter IPL RPO dial-in (strictly for agg/hard lofted swings by set non-tailenders; def/neu stay 0% sixes) */
  if ((intent === "agg" || intent === "hard") && B.b >= 5 && batSkill(bat) >= 65) {
    mul([1.10, 1.15, .96, .98], null);
  }
  /* v510: Fair innings parity — no artificial 1st-innings batting bonus; only mild chase pressure when RRR > 10.5 */
  if (!inn.so && chase(m)) {
    const remOv = Math.max(0.5, (TB(m, inn) - inn.B) / 6);
    const reqRpo = Math.max(0, ((m.tgt || 0) - inn.R) / remOv);
    mul([.87, .84, 1.17, 1.02], "CHASE"); /* v611: the pressure of a chase. Real IPL 2008-26: the team that bats first wins 45%; it was 36% here */
    if (reqRpo > 10.5) mul([.96, .95, 1.05, 1.02], null);
  }
  // Pro Tactics: Bowler setup pressure (consecutive dots build miscue risk on surprise variations)
  if ((inn.dots || 0) >= 2) {
    const hist = inn.dh[bowl] || [];
    const isSurprise = hist.length >= 2 && hist[hist.length - 1] !== eff;
    if (isSurprise) mul([.86, .84, 1.22, 1.06], "SETUP");
  }
  const rl = roleMul(m, inn, bat); if (rl[0] !== 1 || rl[1] !== 1) mul([rl[0], rl[0], rl[1], 1], rl[0] < 1 ? "R:out" : null);
  const dth = inn.so || inn.B >= balls * .8; if (B.b < SETL && !(dth && (roleOf(bat) === "fin" || intent === "hard"))) mul(dth ? [.97, .95, 1.05, 1] : [.92, .88, 1.12, 1.03], "N"); // a finisher walking in at the death doesn't need to get his eye in else if (B.r >= 30) mul([1.05, 1.05, .9, 1], null);
  if (B.b >= SETB && (intent === "agg" || intent === "hard")) mul([1.06, 1.08, .9, .88], null); // a set batter going for it finds the gaps more often
  if (intent === "neu") mul([Math.max(.75, Math.min(1.6, .85 + .035 * batForm(inn, bat) + (B.b >= SETB ? .15 : 0) + (B.b >= ZONE2 ? .1 : 0))), 1, 1, B.b >= SETB ? .88 : 1], null); // rotating the strike: 4s come when he is in form and set
  if (B.b >= ZONE && intent !== "def") mul([SH ? 1.14 : 1.1, SH ? 1.2 : 1.15, .94, .94], "Z"); // in the zone: eyes in, timing sweet
  { // hand vs arm, and the fielding side's quality
    const sb = STY(bat), sw = STY(bowl);
    if (isSpin(bowl)) { if (turnsAway(bowl, bat)) mul([.97, .89, 1, 1.02], null); else mul([1.03, 1.12, 1, .98], null); } // real IPL data (about 100k spin balls): spin turning away from the bat scores about 5% fewer runs and fewer sixes; turning into the batter, more
    else if (sb.lh !== (sw.bowlLh != null ? sw.bowlLh : sw.lh)) mul([.98, 1, 1.04, 1], null); // a different angle: seam across the batter
    else mul([1.03, 1, .98, 1], null); // same hand: the ball comes in line with his strength
    if (inn.ffd == null) inn.ffd = (inn.bx.reduce((t, i) => t + STY(i).fld, 0) / Math.max(1, inn.bx.length)) - 64;
    if (inn.ffd) mul([1 - .003 * inn.ffd, 1 - .002 * inn.ffd, 1 + .004 * inn.ffd, 1], null); // sharp fielders save boundaries and hold catches
  }
  { // player traits: power, rotation, composure (batter); wicket-taking, control, death (bowler)
    const A = ATT(bat), Bw = ATT(bowl), tacGnd = !!(m.tac && m.ch && m.ch.pwr === "neu"), ag = intent === "agg" ? (tacGnd ? .28 : 1) : intent === "hard" ? 1.35 : 0, cl = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
    if (ag) mul([cl(1 + (A.pw - 55) * .005 * ag, .75, 1.35), cl(1 + (A.pw - 55) * .006 * ag, .7, 1.4), cl(1 + ag * ((55 - A.cp) * .014 + (SH ? .55 : .42)), .55, 1.85), 1], null); // going big: weak composure falls quickly, stars barely risk more
    else { const k = intent === "def" ? .7 : 1; mul([intent === "neu" ? cl(1 + (A.pw - 55) * .004, .88, 1.15) : 1, 1, cl(1 + (55 - A.cp) * .004 * k, .85, 1.25), cl(1 - (A.rt - 55) * .008 * k, .72, 1.3)], null); } // rotating: timing finds the gaps
    if (ag) mul([1, 1, 1, cl(1 - (A.rt - 55) * .004, .88, 1.15)], null);
    const bw = intent === "def" ? .5 : intent === "neu" ? .6 : 1, yw = eff === "york" || eff === "wide" ? 1.6 : 1;
    mul([cl(1 - (Bw.ct - 55) * .004 * yw, .8, 1.2), cl(1 - (Bw.ct - 55) * .004 * yw, .8, 1.2), cl(1 + (Bw.wk - 55) * .007 * bw, .7, 1.45), cl(1 + (Bw.ct - 55) * .005, .85, 1.25)], null);
    if (inn.so || inn.B >= TB(m, inn) * .8) mul([cl(1 - (Bw.dt - 55) * .005, .8, 1.2), cl(1 - (Bw.dt - 55) * .005, .8, 1.2), cl(1 + (Bw.dt - 55) * .005, .8, 1.3), 1], null); // death-overs bowling
  }
  { // an unproven bowler against a marquee batter gets hit; but a bowler's first over is watched carefully
    const unc = !WSTY[nm(bowl)] && P[bowl][3] < 80 && bowlSkill(bowl) < 78, mq = P[bat][3] >= 90 || P[bat][4], BWo = inn.bw[bowl], first = !BWo || BWo.b < 6;
    const dthO = inn.so || inn.B >= TB(m, inn) * .8; // at the death nobody sees an over off: everyone is swinging
    if (unc && mq && intent !== "def") mul(dthO ? [1.25, 1.3, .92, .88] : first ? [1.05, 1.06, .98, .97] : [1.16, 1.2, .94, .92], !first || dthO ? "UM" : null); // marquee batter smells blood
    else if (unc && dthO && intent !== "def") mul([1.1, 1.12, .96, .94], null); // an unproven bowler at the death is under the pump against anyone
    else if (first && !unc && !dthO) mul(intent === "def" ? [1, 1, 1, 1] : [.94, .94, 1, 1.05], null); // new bowler, batters see the first over off
  }
  { // subtle set-batter & strike-bowler poise (primary rating vs rating matchup is unified in ballProbs so it never double-compounds!)
    const set = B.b >= SETB ? 1.12 : B.b >= SETL ? 1.04 : .94;
    if (intent !== "def") mul([set, set, 2 - set, 1], null);
  }
  {
    const rawAxT = (m.ch && m.ch.ax != null && isFinite(m.ch.ax)) ? m.ch.ax : (m.ch && m.ch.line === "off" ? 0.24 : m.ch && m.ch.line === "leg" ? -0.22 : 0);
    const stcT = (m.ch && m.ch.stance != null && isFinite(m.ch.stance)) ? m.ch.stance : 0;
    const effAxT = rawAxT - stcT * 0.85;
    const effLnT = effAxT > 0.14 ? "off" : effAxT < -0.14 ? "leg" : (m.ch && (m.ch.line === "leg" || m.ch.line === "st" || m.ch.line === "off") ? m.ch.line : "st");
    const tm = tacMul(m, inn, bat, effLnT, eff);
    if (tm) mul(tm, "TAC");
  }
  const DEATH_FIN = ["MS Dhoni", "Rinku Singh", "Rahul Tewatia", "Andre Russell", "Hardik Pandya", "Tim David"], SPIN_KILL = ["Heinrich Klaasen", "Suryakumar Yadav", "Rishabh Pant", "Shivam Dube"];
  if ((inn.so || inn.B >= TB(m, inn) * .8) && DEATH_FIN.includes(nm(bat)) && intent !== "def") mul([1.12, 1.15, .85, .9], "CL"); // clutch finisher
  if (SPIN_KILL.includes(nm(bat)) && isSpin(bowl) && intent !== "def") mul([1.2, 1.2, .95, .95], "SD"); // spin destroyer
  { // a batter has to get his eye in before he can hit sixes; born hitters (Russell, Pooran...) can go from ball one
    const early = SH ? 3 : 6, born = BORN_HITTERS.has(nm(bat)), dthB = inn.so || inn.B >= TB(m, inn) * .8;
    if ((intent === "agg" || intent === "hard") && !born) {
      if (B.b < early && !(dthB && roleOf(bat) === "fin")) mul(intent === "hard" ? [.96, .55, 1.08, 1] : [.98, .72, 1.03, 1], "N6");
      else if (B.b >= SETB || B.r >= 20) mul([1.02, 1.14, .96, 1], null);
    } else if (born && intent === "hard") mul([1, 1.06, 1, 1], null);
  }
  const dots = inn.dots || 0; if (dots >= 3 && intent !== "def") mul([1, 1, 1 + (intent === "hard" ? .08 : .06) * (Math.min(dots, 6) - 2), 1], "PR"); // dot-ball pressure: the big shot to break it is the risky one
  { const hh = m.h2h && m.h2h[bowl + ":" + bat]; if (hh && intent !== "def") mul([.97, .95, 1 + .07 * Math.min(hh, 3), 1.02], hh >= 2 ? "H2H" : null); // he has got him out before in this tournament
    else if (!m.nets) { const d = duelOf(bat, bowl); if (d && d[0] >= 12) { const ex = d[0] / 22, ed = clamp((d[2] - ex) / (1 + ex), -1, 1); if (Math.abs(ed) > .2 && intent !== "def") mul([1 - .03 * ed, 1 - .04 * ed, 1 + .06 * ed, 1], ed > .5 ? "H2H" : null); } } } /* v370: the career duel: a bowler who keeps getting him has a small edge in his head */
  { const mb = moodOf(inn, bat), mo = moodOf(inn, bowl); /* v370 mood: a buzzing batter middles more, a rattled one nicks more; same for the bowler */
    if (mb) mul([1 + .04 * mb, 1 + .05 * mb, 1 - .05 * mb, 1 - .03 * mb], mb <= -.5 ? "NRV" : null);
    if (mo) mul([1 - .03 * mo, 1 - .03 * mo, 1 + .04 * mo, 1 + .02 * mo], null); }
  if (pp) mul([1, .85, 1, 1], null); // fielding restrictions: fours more than sixes early on
  const midO = !pp && !inn.so && inn.B < balls * .8; if (sp && midO) mul([.9, .86, 1.1, 1.06], null); // spin squeezes the middle overs
  if (inn.fh) mul([1.2, 1.35, 0, .85], "FH"); // free hit: swing away, can't be caught or bowled
  if (ln === "st" && eff !== "wide") mul(sp ? [.95, .95, 1.1, 1] : [1.08, .95, 1.12, .95], "L:st");
  if (inn.fld === "trap") { if (eff === "bounce") mul([1, .6, 1.5, 1], "F:trap"); else if (eff === "good" || eff === "york") mul([1.1, 1, 1, 1], null); }
  if (inn.cust && inn.spots) { // fielders moved away from the standard set: the ball now meets a different field than the template
    const W = REG_W[sp ? "spin" : eff] || REG_W.good, c = fieldRead(spotsToF(inn.spots, inn.fld), W), b0 = fieldRead(spotsToF(inn.cust, inn.fld), W), d1 = c.open - b0.open, d2 = c.cov - b0.cov, cl = x => Math.max(.8, Math.min(1.3, x));
    if (d1 || d2) mul([cl(1 + .5 * d1), cl(1 + .15 * d1), cl(1 + .1 * d2), cl(1 + .25 * d2)], null);
  }
  if (FL(m, inn.bat, "fg") && !inn.so) { // the batter picks his shot for the open side of the field, not just the ball
    const W0 = REG_W[sp ? "spin" : eff] || REG_W.good, F = spotsToF(inn.spots, inn.fld), W1 = { ...W0 }; let t0 = 0; for (const g in W0) t0 += W0[g];
    for (const g in REG) { const [lo, hi] = REG[g]; if (!F.some(f => f[1] > .6 && inReg(f[0], lo - 18, hi + 18))) W1[g] = (W1[g] || 0) + .5 * t0; }
    const r0 = fieldRead(F, W0), r1 = fieldRead(F, W1), d1 = r1.open - r0.open, cl = x => Math.max(.8, Math.min(1.3, x));
    if (d1 > 0) mul([cl(1 + .5 * d1), cl(1 + .15 * d1), 1, cl(1 - .2 * d1)], null);
  }
  if (inn.fld === "ring") { if (eff === "wide") mul([.6, .9, 1.15, 1.1], "F:ring"); else if (ln === "st") mul([1.2, 1, 1, 1], null); }
  { // real-life profile (Cricsheet IPL + T20I): how THIS batter and bowler really play each phase, and a batter against pace vs spin
    const pk = pp ? "pp" : (inn.so || inn.B >= balls * .8) ? "dth" : "mid", pb = PROF.b[nm(bat)], po = PROF.o[nm(bowl)], E = .6, pw = (x, e) => Math.pow(x, e);
    if (pb) for (const k of [pk, sp ? "spin" : "pace"]) { const f = pb[k]; if (f) mul([pw(f[0], E), pw(f[0], E), pw(f[1], E), pw(1 / f[0], .3)], null); }
    if (po && po[pk]) { const f = po[pk]; mul([pw(f[0], E), pw(f[0], E), pw(f[1], E), 1], null); }
  }
  return { a, why };
}
function fieldsAllowed(m, inn) {
  if (inn.so) return FIELDS.slice();
  const tb = TB(m, inn);
  if (inn.B < tb * .3) return ["att", "bal"];
  return inn.B >= tb * .8 ? FIELDS.slice() : ["att", "bal", "def"];
}
/* ---- Pro tactics: named fielding spots, bowler line, batter side ---- */
const phaseOf = (m, inn) => { const tb = TB(m, inn); return inn.so ? 2 : inn.B < tb * .3 ? 0 : inn.B >= tb * .8 ? 2 : 1; };
function setSpots(m, team, spots) { // bowling side moves its fielders (only legal fields are accepted)
  const inn = cur(m); if ((!m.tac && !m.sk) || !inn || m.ph !== "inn" || team !== inn.bowl || inn.bow == null) return "Not now";
  if (!["ball", "bowl", "pause", "bowler"].includes(m.need) || (m.need === "ball" && m.ch.bowl)) return "Not now";
  const bad = spotsLegal(spots, phaseOf(m, inn)); if (bad) return bad;
  inn.spots = spots.slice(); inn.fld = fldOfSpots(spots);
  if (m.ch) m.ch.fldOpen = 0;
  if (m.need === "ball" || m.need === "bowl") { fldKeep(m); }
  return "";
}
/* [fours, sixes, wickets, dots] from where the batter hits, given the field and the bowler's line */
/* Reverse swing: an old, scuffed ball (the last ~45% of an innings), a dry or true pitch and a quick bowler who can hold the shine.
   The ball then swings later and further, and the full ball / yorker is deadly. Shown to everyone as "reverse swing". */
/* REAL CONDITIONS, one place: how much the ball swings (new ball only, longer under cloud, less with dew), seams (green pitch) and turns
   (dry pitch, wearing as the match goes on, less with dew) right now. Used by the engine and sent to the phones so the picture matches. */
function condF(m, inn) {
  const tb = TB(m, inn) || 120, f = inn ? inn.B / tb : 0, cl = m.cloud ? 1 : 0, ch2 = m.cur % 2 === 1;
  const bA = inn ? inn.B : 0, full = cl ? 27 : 18, end = cl ? 60 : 42; // the ball's age in balls: full swing for 3 overs, gone by over 7 (overcast: 4.5 and 10). A 2 or 5-over game is all new ball
  let sw = bA <= full ? 1 : bA >= end ? 0 : 1 - (bA - full) / (end - full);
  const dewW = (m.dew && ch2) ? clamp((bA - 12) / 18, 0, 1) : 0; // dry new ball swings in overs 1-2 of a chase; dew soaks in across overs 3-5
  sw *= (m.pitch === "green" ? 1.15 : m.pitch === "red" ? 1.08 : m.pitch === "flat" ? .8 : m.pitch === "slow" ? .92 : 1) * (cl ? 1.3 : 1) * (dewW > 0 && !(inn && inn.bchg) ? (1 - .40 * dewW) : 1);
  const sm = m.pitch === "green" ? 1.6 : m.pitch === "red" ? 1.25 : m.pitch === "slow" ? 1.18 : m.pitch === "flat" ? .6 : m.pitch === "dry" ? .85 : 1;
  const wear = m.pitch === "dry" ? (ch2 ? .15 : 0) + .2 * f : m.pitch === "slow" ? (ch2 ? .12 : 0) + .18 * f : m.pitch === "red" ? (ch2 ? .06 : 0) + .10 * f : m.pitch === "bal" ? (ch2 ? .05 : 0) + .08 * f : 0;
  let tn = (m.pitch === "dry" ? 1.3 : m.pitch === "slow" ? 1.22 : m.pitch === "red" ? 1.10 : m.pitch === "green" ? .85 : m.pitch === "flat" ? .8 : 1) + wear;
  if (dewW > 0) tn *= inn && inn.bchg ? (1 - (m.pitch === "green" ? .28 : .15) * dewW) : (1 - .35 * dewW);
  return { sw: +clamp(sw, 0, 1.4).toFixed(2), sm, tn: +tn.toFixed(2), wear: +wear.toFixed(2) };
}
const BORN_HITTERS = new Set(["Andre Russell", "Kieron Pollard", "Nicholas Pooran", "Chris Gayle", "Shimron Hetmyer", "Travis Head", "Glenn Maxwell", "Heinrich Klaasen", "Tim David", "Abhishek Sharma", "Jake Fraser-McGurk", "Phil Salt", "Liam Livingstone", "Yusuf Pathan", "Virender Sehwag", "AB de Villiers", "Sunil Narine", "Rinku Singh", "Shivam Dube", "Hardik Pandya", "Rovman Powell", "Romario Shepherd", "Priyansh Arya"]); // can hit from ball one
function revSwing(m, inn, bowl) {
  if (!inn || bowl == null || isSpin(bowl) || m.pitch === "green") return false;
  const tb = (m.ov || 5) * 6; if (tb < 30 || inn.B < tb * .55) return false;
  return bowlSkill(bowl) >= 78;
}
function tacMul(m, inn, bat, ln3, eff) {
  const side = m.ch.side, shot = ({ off_drive: "sdrive", on_drive: "sdrive", leg_glance: "flick" })[m.ch.shot] || m.ch.shot, del = eff || m.ch.bowl, it = m.ch.pwr || m.ch.bat, stc = m.ch.stance || 0;
  if (!m.tac || !inn.spots) return null;
  const k = spotStats(inn.spots);
  const D = side === "off" ? k.offD : side === "leg" ? k.legD : Math.round((k.offD + k.legD) / 2);
  const I = side === "off" ? k.offI : side === "leg" ? k.legI : Math.round((k.offI + k.legI) / 2);
  const bSk = effBatRating(m, inn, bat), wSk = effBowlRating(m, inn, inn.bow);
  const skDiff = clamp((bSk - wSk) / 11.5, -1.65, 1.65);
  const wCls = clamp(0.84 + (wSk - 80) * 0.016, 0.72, 1.24);
  const cls = 1 + Math.max(-1.5, Math.min(1.6, (bSk - 82) / 11)) * .16; // live batting skill + form finds gaps more cleanly
  let f4, f6, fw, gapDotMul = 1.0;
  // 1. Field Gaps (Exact 360-degree wheel angle gap if m.ch.wang is set, else side stats)
  // v474: Recognize two-fielder straight/deep brackets (e.g. Long-off at 157.5° + Long-on at 202.5° flanking 180°)
  const strDeepCnt = (inn.spots || []).filter(n => n === "Long-off" || n === "Long-on").length;
  const strInnerCnt = (inn.spots || []).filter(n => n === "Mid-off" || n === "Mid-on").length;
  if (m.ch) m.ch._gapRun = null;
  if (m.ch && m.ch.wang != null && isFinite(m.ch.wang)) {
    const gW = gaps(m.ch.wang, inn.fld, inn.spots);
    /* v551: a ground shot hit straight at a fielder: an inner-ring man stops the single and the two, a boundary rider in line turns the two into one */
    if (gW.inner < 8) m.ch._gapRun = [0.55, 0.30, 0.15, 1.35];
    else if (gW.inner < 12) m.ch._gapRun = [0.85, 0.60, 0.40, 1.15];
    else if (gW.deep < 9) m.ch._gapRun = [1.10, 0.45, 0.20, 1.00];
    else if (gW.deep < 14) m.ch._gapRun = [1.05, 0.75, 0.55, 1.00];
    const brkD = isBracketed(m.ch.wang, inn.fld, inn.spots, true, 26);
    const brkI = isBracketed(m.ch.wang, inn.fld, inn.spots, false, 38) && strInnerCnt >= 2 && adiff(m.ch.wang, 180) <= 22;
    if (brkD || gW.deep < 11) {
      if (it === "hard") {
        const elitePenalty = wSk >= 88 ? 0.78 : wSk >= 84 ? 0.88 : 1.0;
        f4 = .52 * elitePenalty; f6 = .42 * elitePenalty; fw = 1.62; gapDotMul = 1.16;
      } else { f4 = .54; f6 = .66; fw = 1.18; gapDotMul = 1.12; } // two boundary riders flanking straight (or direct rider) cut off fours!
    } else if (gW.inner < 10 || brkI) {
      if (it !== "hard") { f4 = .58; f6 = .64; fw = 1.30; gapDotMul = 1.22; }
      else { f4 = .80; f6 = .84; fw = 1.18; gapDotMul = 1.08; }
    }
    else if (gW.deep >= 22 && gW.inner >= 13) { f4 = 1.36 * cls; f6 = 1.26 * cls; fw = .84; gapDotMul = .68; }
    else if (gW.deep >= 16 && gW.inner >= 11) { f4 = 1.18 * cls; f6 = 1.12 * cls; fw = .92; gapDotMul = .80; }
    else { f4 = 1.02 * cls; f6 = .98 * cls; fw = 1.00; gapDotMul = .90; }
  } else if (side === "any" && strDeepCnt >= 2) { f4 = .58; f6 = .64; fw = 1.36; gapDotMul = 1.14; } // Long-off + Long-on both set: straight V locked down
  else if (side === "any" && (strDeepCnt === 1 && strInnerCnt >= 2)) { f4 = .78; f6 = .82; fw = 1.14; gapDotMul = 1.04; }
  else if (D === 0 && I <= 2) { f4 = 1.30 * cls; f6 = 1.22 * cls; fw = .85; gapDotMul = .74; }
  else if (D === 0) { f4 = 1.18 * cls; f6 = 1.12 * cls; fw = .92; gapDotMul = .82; }
  else if (D === 1) { f4 = .98; f6 = .96; fw = 1.05; gapDotMul = .94; }
  else { f4 = .72; f6 = .72; fw = 1.42; gapDotMul = 1.14; } // hitting into a packed ring: few boundaries, many catches

  const isSp = isSpin(inn.bow);
  const rawAx = (m.ch && m.ch.ax != null && isFinite(m.ch.ax)) ? m.ch.ax : (ln3 === "off" ? 0.25 : ln3 === "leg" ? -0.22 : 0);
  const ayCur = (m.ch && m.ch.ay != null && isFinite(m.ch.ay)) ? m.ch.ay : 0.38;

  // Check if the bowler (or bowling team) is spamming the same pitch spot or leg-stump line repeatedly
  const spHist = (inn.spotHist && inn.spotHist[inn.bow]) || [];
  const tmHist = inn.teamSpotHist || [];
  const curBside = (m.ch && m.ch.bside) || "otw";
  const curVtype = (m.ch && m.ch.vtype) || del;
  let spotRep = 0, varWinRep = 0;
  for (let idx = spHist.length - 1; idx >= 0; idx--) {
    const prev = spHist[idx];
    if (!prev) break;
    const sameVar = (prev.vtype || prev.del) === curVtype;
    // Wider 0.22 x 0.18 pitch zone prevents micro-nudging by 0.12 to bypass spot-spam detection
    const closeSpot = sameVar && Math.abs(rawAx - prev.ax) <= 0.22 && Math.abs(ayCur - prev.ay) <= 0.18;
    if (closeSpot) spotRep++;
    else break;
  }
  const recent4 = spHist.slice(-4);
  for (const prev of recent4) {
    if (prev && ((prev.vtype || prev.del) === curVtype && Math.abs(ayCur - prev.ay) <= 0.20 && Math.abs(rawAx - prev.ax) <= 0.30)) varWinRep++; // same type, length AND line: a bowler hitting a good length on different lines is accurate, not predictable
  }
  if (varWinRep >= 2 && spotRep < 1) spotRep = 1;
  if (varWinRep >= 3 && spotRep < 2) spotRep = 2;
  let legLineRep = 0;
  if (rawAx <= -0.15) {
    for (let idx = spHist.length - 1; idx >= 0; idx--) {
      const prev = spHist[idx];
      if (prev && prev.ax <= -0.15) legLineRep++;
      else break;
    }
    const legWin = spHist.slice(-4).filter(prev => prev && prev.ax <= -0.15).length;
    if (legWin >= 3 && legLineRep < 2) legLineRep = 2;
    else if (legWin >= 2 && legLineRep < 1) legLineRep = 1;
  }
  /* v551: hitting the same spot is good bowling. Only a repeated SLOT ball (half-volley zone, not a yorker) to a SET batter gets read and hit */
  const spotRaw = spotRep;
  { const fcd = (inn.bt && inn.bt[bat] && inn.bt[bat].b) || 0, slot = del !== "york" && ayCur >= 0.15 && ayCur < 0.32 && Math.abs(rawAx) <= 0.45;
    if (!(slot && fcd >= 6)) spotRep = 0; }
  m.ch._spotRep = spotRep;
  m.ch._legLineRep = legLineRep;

  // Check if batter is camping on an extreme crease guard repeatedly
  const bHistStc = (inn.batShHist && inn.batShHist[bat]) || [];
  let stcSpam = 0;
  if (Math.abs(stc) >= 0.20) {
    for (let idx = bHistStc.length - 1; idx >= 0; idx--) {
      const pv = bHistStc[idx];
      if (pv && pv.stc != null && Math.abs(pv.stc) >= 0.20 && Math.sign(pv.stc) === Math.sign(stc)) stcSpam++;
      else break;
    }
  }

  // Effective horizontal reach distance relative to batter's crease guard (stc > 0 = moved toward off, stc < 0 = backed away to leg)
  // If the bowler keeps bowling to the same spot (spotRep >= 1), the batter anticipates and shifts automatically toward rawAx!
  const reachDamp = spotRep >= 2 ? 0.25 : spotRep === 1 ? 0.55 : 1.0;
  const effAx = (rawAx - stc * 0.85) * reachDamp;

  // Batter Crease Stance Positioning + Extreme Crease-Camping Blind-Stump Exposure Penalty
  if (stc > 0.08) { // Stepped across toward off stump
    if (rawAx > 0.14) { f4 *= 1.14; fw *= .88; } // Reaches outside-off comfortably
    else if (rawAx <= 0.05) {
      fw *= 1.22;
      // Extreme shuffle across to off (>0.20) while bowler fires at leg/middle stump or cramps with a bouncer
      if (stc >= 0.20 && rawAx <= 0.02) {
        const expMul = del === "york" ? 1.65 : del === "bounce" ? 1.45 : 1.38;
        fw *= expMul * (stcSpam >= 1 ? 1.18 : 1.0);
        f4 *= 0.68; f6 *= 0.56;
        if (del !== "bounce") m.ch._crossEdge = "exposed_stumps";
      }
    }
  } else if (stc < -0.08) { // Backed away toward leg stump
    if (side === "off" && rawAx <= 0.28) { f4 *= 1.12; f6 *= 1.14; } // Created room to free the arms through the off side
    if (del === "york" && Math.abs(rawAx) <= 0.16) { fw *= (stc <= -0.20 ? 1.62 : 1.26); if (stc <= -0.20) m.ch._crossEdge = "exposed_stumps"; } // Stumps left wide open to a yorker
    else if (stc <= -0.20 && rawAx >= 0.04 && rawAx <= 0.18 && (del === "good" || del === "full")) {
      fw *= 1.38 * (stcSpam >= 1 ? 1.15 : 1.0); f4 *= 0.78;
      m.ch._crossEdge = "exposed_stumps";
    }
    if (rawAx > 0.35) { f4 *= 0.70; f6 *= 0.62; fw *= (stc <= -0.20 ? 1.52 : 1.32); } // Backed away to leg while bowler bowled wide outside off -> out of reach!
  }

  // Over the Wicket (otw) vs Around the Wicket (atw) Release Angle Physics
  const bSty = STY(inn.bow) || {}, batSty = STY(bat) || {};
  const bowlLh = !!(bSty.bowlLh != null ? bSty.bowlLh : bSty.lh), batLh = !!batSty.lh;
  const sameHand = bowlLh === batLh;
  const anglesAcross = (sameHand && curBside === "atw") || (!sameHand && curBside === "otw");
  if (anglesAcross && effAx > 0.16 && side === "leg") {
    // Ball slanting across the batter Toward off-side: dragging it back across the line to leg is extra risky
    f4 *= 0.82; f6 *= 0.78; fw *= 1.22;
  } else if (!anglesAcross && effAx < 0.12 && side === "leg") {
    // Ball angling into the pads: natural angle to clip/whip through the leg side
    f4 *= 1.08; fw *= 0.94;
  }

  let fdTac = gapDotMul;
  const isDefOrLeave = shot === "def" || shot === "leave" || it === "def" || it === "leave";
  const isLegStroke = !isDefOrLeave && (["sweep", "slog_sweep", "flick", "pull", "hook", "heli"].includes(shot) || (side === "leg" && !["drive", "sdrive", "loft", "charge", "punch", "cut", "late_cut", "upper_cut", "rsweep"].includes(shot)));
  const isOffStroke = !isDefOrLeave && (["drive", "cut", "late_cut", "upper_cut", "rsweep"].includes(shot) || (side === "off" && !["flick", "pull", "hook", "sweep", "slog_sweep", "sdrive", "loft", "charge", "punch", "scoop", "ramp", "heli"].includes(shot)));
  const isShortBall = isSp ? (ayCur >= 0.44) : (del === "bounce" || ayCur >= 0.60);

  // v461: Compute swing/spin arrival shift BEFORE cross-line checks so a ball turning/swinging onto the stumps isn't penalized as wide
  const swChoice = m.ch.sw || (ln3 === "off" ? "out" : "in");
  if ((curVtype === "wobble" || swChoice === "wobble") && m.ch && m.ch._wobDir == null) m.ch._wobDir = rnd() < 0.5 ? 1 : -1;
  const moveShift = arrShift(m, inn.bow, ayCur, bat);
  const revOn = !isSp && !isShortBall && revSwing(m, inn, inn.bow) && (swChoice === "out" || swChoice === "in");
  const arrAx = effAx + moveShift * (revOn ? 1.35 : 1);
  const chkAx = isSp ? (effAx + moveShift * 0.85) : (effAx + moveShift * 0.55);

  // 2. Realistic Line of Delivery vs. Shot Direction (Fixes sweeping/flicking wide offside balls to leg & cutting leg-stump balls)
  if (isLegStroke && chkAx > 0.15 && shot !== "rsweep") {
    // Ball is outside off relative to batter's guard, and batter is trying to sweep / flick / pull across the line to the leg side!
    // Cancel any open leg-side gap bonus because fetching from outside off prevents clean gap piercing
    f4 = Math.min(f4, 0.90); f6 = Math.min(f6, 0.84); fw = Math.max(fw, 1.08);
    if (chkAx > 0.40) {
      // Way outside off (5th-7th stump): sweeping or whipping across the line is a massive leading-edge / drag-on risk!
      f4 *= 0.22; f6 *= 0.12; fw *= 2.25; fdTac *= 1.42;
      m.ch._crossEdge = "wide_off_to_leg";
    } else if (chkAx > 0.25) {
      // Clear outside off: reaching across body to drag to leg side
      f4 *= 0.44; f6 *= 0.34; fw *= 1.72; fdTac *= 1.25;
      m.ch._crossEdge = "off_to_leg";
    } else {
      // Just outside off (4th stump) hit across the line
      f4 *= 0.68; f6 *= 0.58; fw *= 1.36; fdTac *= 1.12;
    }
  } else if (isOffStroke && chkAx < -0.15 && shot !== "rsweep") {
    // Ball is on leg stump / pads and batter didn't back away to make room, but tries to cut or drive to off side -> cramped on body!
    f4 = Math.min(f4, 0.90); f6 = Math.min(f6, 0.84); fw = Math.max(fw, 1.08);
    if (chkAx < -0.30) {
      f4 *= 0.28; f6 *= 0.18; fw *= 2.05; fdTac *= 1.35;
      m.ch._crossEdge = "cramped_cut";
    } else {
      f4 *= 0.48; f6 *= 0.36; fw *= 1.62; fdTac *= 1.20;
      m.ch._crossEdge = "cramped_cut";
    }
  } else if (Math.abs(chkAx) <= 0.15) {
    if (shot === "sdrive" || shot === "flick" || shot === "def" || (shot === "loft" && del !== "bounce")) { f4 *= 1.15; fw *= .82; }
    else if ((shot === "cut" || shot === "late_cut") && !isShortBall) { f4 *= .52; fw *= 1.55; fdTac *= 1.20; } // Cramped trying to cut/late-cut a ball on the stumps!
  } else if (side === "off" || side === "leg") {
    if (ln3 === side) { if (D <= 1) { f4 *= 1.15; fw *= .86; } else { fw *= 1.04; } } // Playing with the line
    else { f4 *= .76; f6 *= .74; fw *= 1.26; }
  }

  // v461: moveShift, revOn, arrAx already computed above
  if (revOn && (del === "york" || del === "full" || del === "good")) { fw *= del === "york" ? 1.16 : 1.08; f4 *= .95; } /* late reverse swing at the toes */

  if (!isSp && (del === "good" || del === "full" || del === "york" || del === "slow")) {
    if (moveShift > 0.08) { // Outswinger / Leg-cutter moving away towards off
      if (arrAx > 0.12 && isLegStroke) {
        // Playing across the line to leg against a ball swinging/cutting away = leading edge / bowled / LBW!
        f4 *= 0.56; f6 *= 0.44; fw *= 1.54; fdTac *= 1.22;
      } else if (arrAx > 0.16 && it === "hard" && (shot === "drive" || shot === "loft" || shot === "charge" || shot === "sdrive" || shot === "off_drive" || shot === "on_drive" || shot === "inside_out")) {
        // v528: real outswing outside-off edge risk on hard swings
        f4 *= 0.85; f6 *= 0.70; fw *= 1.30;
      } else if (ln3 === "off") {
        if (shot === "drive") { f4 *= 1.10; fw *= .94; }
        else if (shot === "cut" && isShortBall) { f4 *= 1.18; fw *= .90; }
      } else if (ln3 === "st" || ln3 === "leg") {
        if (shot === "sdrive" || shot === "drive") { f4 *= 1.10; fw *= .92; }
      }
    } else if (moveShift < -0.08) { // Inswinger / Off-cutter nipping back into stumps/pads
      if ((shot === "cut" || shot === "late_cut" || shot === "upper_cut" || (shot === "drive" && arrAx < 0.06)) && del !== "bounce") {
        // Cutting or driving wide outside off when the ball jags back in = chopped onto stumps / bowled through the gate!
        f4 *= 0.56; f6 *= 0.44; fw *= 1.54; fdTac *= 1.22;
      } else if (stc > 0.08 && arrAx <= 0.08 && !isDefOrLeave) {
        // Shuffled across to off and caught by an in-ducker at the stumps = plumb LBW!
        fw *= 1.30; f4 *= 0.86;
      } else if ((shot === "flick" || shot === "sdrive") && arrAx <= 0.14) {
        f4 *= 1.14; fw *= .90;
      }
    }
  }

  const shortSkillScale = bSk >= 88 ? 1.15 : bSk >= 80 ? 1.0 : bSk >= 70 ? 0.78 : 0.48;
  if (isSp) {
    if (isShortBall && it !== "def") {
      // Short spin long-hop: punishes bad length, scaled by batter's actual batting skill (unless dragging wide off to leg!)
      if (!(isLegStroke && effAx > 0.25)) {
        f4 *= 1.68 * shortSkillScale;
        f6 *= (it === "hard" ? 1.95 : 1.35) * shortSkillScale;
        fw *= (bSk >= 78 ? .78 : 1.12);
        fdTac = .68;
      }
    } else if (ayCur <= 0.28) {
      if (shot === "charge" || shot === "sdrive" || shot === "drive" || shot === "loft" || ((shot === "sweep" || shot === "slog_sweep" || shot === "flick") && effAx <= 0.20)) {
        f4 *= 1.10; f6 *= 1.10; fw *= .94;
      } else if (shot === "cut" || shot === "late_cut" || shot === "pull") {
        f4 *= .60; fw *= 1.42; // Too full to cut or pull a tossed-up spinner!
      }
    }
    if (del === "arm" || swChoice === "arm") {
      if ((shot === "sweep" || shot === "slog_sweep" || shot === "charge" || shot === "cut") && !isShortBall) {
        // Quicker Arm Ball skids straight on: sweeping, charging, or cutting late gets beaten for pace!
        f4 *= 0.66; f6 *= 0.54; fw *= 1.46; fdTac *= 1.18;
      } else if (shot === "punch" || shot === "sdrive" || shot === "flick") { f4 *= 1.10; fw *= .94; }
    } else if (moveShift > 0.06) {
      // Ball genuinely turns AWAY from batter's off-stump (Leg-spin/SLA stock vs RHB, or Off-spin/Carrom vs LHB, etc.)
      if ((shot === "sweep" || shot === "slog_sweep" || shot === "flick" || shot === "charge" || ((shot === "loft" || shot === "on_drive") && arrAx > 0.18)) && !isShortBall) {
        f4 *= (arrAx > 0.14 ? 0.54 : 0.74);
        f6 *= (arrAx > 0.14 ? 0.44 : 0.66);
        fw *= (arrAx > 0.14 ? 1.58 : 1.34);
        fdTac *= 1.20;
      } else if (shot === "cut" || shot === "drive" || shot === "rsweep") { f4 *= 1.12; fw *= .93; }
    } else if (moveShift < -0.06) {
      // Ball genuinely turns INTO batter's stumps/pads (Off-spin stock vs RHB, Leg-spin googly vs RHB, etc.)
      if ((shot === "cut" || shot === "late_cut" || (shot === "drive" && arrAx < 0.04)) && ayCur < 0.42 && effAx < 0.24) {
        f4 *= 0.60; f6 *= 0.52; fw *= 1.46; fdTac *= 1.18;
      } else if (del === "flight" && it === "hard" && shot !== "charge" && shot !== "slog_sweep") {
        f6 *= 0.80; fw *= 1.26;
      } else if ((shot === "flick" || shot === "sweep" || shot === "slog_sweep") && effAx <= 0.18) { f4 *= 1.10; fw *= .94; }
      else if (shot === "drive" || shot === "sdrive" || shot === "charge") { f4 *= 1.10; fw *= .94; }
    }
  }

  // 3. Length & Shot Clash Matchups + Quality Good-Length & Change-of-Pace Bowling Rewards
  const prevSpot = spHist.length ? spHist[spHist.length - 1] : null;
  const changedVar = prevSpot && (prevSpot.vtype || prevSpot.del) !== curVtype;
  const changedLen = prevSpot && Math.abs(ayCur - prevSpot.ay) >= 0.16;
  const decPick = clamp(1 - skDiff * 0.10, 0.84, 1.18); // elite/in-form batters pick variations from the hand better; out-of-form batters get deceived more
  const prev2Spot = spHist.length >= 2 ? spHist[spHist.length - 2] : null;
  const setupTrap = !!(prevSpot && prev2Spot && Math.abs(prevSpot.ax - prev2Spot.ax) <= 0.24 && Math.abs(prevSpot.ay - prev2Spot.ay) <= 0.18 && (changedVar || changedLen || Math.abs(rawAx - prevSpot.ax) >= 0.22));
  if ((changedVar || changedLen || setupTrap) && (curVtype === "slow" || curVtype === "offc" || curVtype === "legc" || curVtype === "wobble" || curVtype === "googly" || curVtype === "carrom" || curVtype === "arm" || del === "york" || del === "bounce" || setupTrap)) {
    // Smart bowling mix-up & 2-ball Setup Trap reward (works equally for Human & AI bowlers, Pace & Spin)
    const trapMul = setupTrap ? 1.18 : 1.0;
    fw *= (1 + ((it === "hard" ? 0.36 : it === "def" ? 0.05 : 0.22) * wCls * decPick * trapMul));
    f4 *= (it === "hard" ? 0.78 : 0.88) / Math.sqrt(decPick * trapMul);
    f6 *= (it === "hard" ? 0.70 : 0.82) / Math.sqrt(decPick * trapMul);
    fdTac *= (setupTrap ? 1.14 : 1.10);
  }
  if (!isSp && !isShortBall && del !== "full" && del !== "york" && ayCur >= 0.30 && ayCur <= 0.50 && rawAx >= -0.10 && rawAx <= 0.30) {
    // Textbook Good-Length Corridor of Uncertainty: scaled by bowler live skill/form (wCls)!
    fw *= (1 + ((it === "hard" ? 0.42 : it === "def" ? 0.0 : 0.24) * wCls));
    f4 *= (it === "hard" ? 0.78 : 0.88);
    f6 *= Math.max(0.46, 0.74 - 0.16 * Math.max(0, wCls - 1));
    fdTac *= 1.10;
  } else if (isSp && !isShortBall && ayCur >= 0.24 && ayCur <= 0.44 && Math.abs(rawAx) <= 0.26) {
    // Textbook Good-Spin Length on the stumps/fourth stump: charging a good-length spinner carries real stumping/caught risk!
    fw *= (1 + ((it === "hard" ? (shot === "charge" ? 0.40 : 0.36) : it === "def" ? 0.0 : 0.22) * wCls));
    f4 *= 0.86;
    f6 *= Math.max(0.50, 0.78 - 0.14 * Math.max(0, wCls - 1));
    fdTac *= 1.08;
  }
  if (!isSp && isShortBall) { // Short Pitch / Bouncer from Pace
    if (bSk < 68) {
      // Tailenders & weak batters get hurried by fast short balls / bouncers
      f4 *= .65; f6 *= .25; fw *= 1.48; fdTac = 1.15;
    } else if ((shot === "pull" || shot === "hook") && effAx <= 0.20 && rawAx <= 0.20) {
      f4 *= 1.52 * shortSkillScale; f6 *= (it === "hard" ? 1.72 : 1.22) * shortSkillScale; fw *= (it === "hard" ? 1.02 : .92); fdTac = .76;
    } else if ((shot === "pull" || shot === "hook") && rawAx > 0.20) {
      // Fetching a short ball / bouncer from outside off across the line to leg -> top-edge risk, never a free six!
      f4 *= 0.52; f6 *= 0.18; fw *= 1.58; fdTac = 1.22;
      if (!m.ch._crossEdge) m.ch._crossEdge = "off_to_leg";
    } else if ((shot === "cut" || shot === "upper_cut" || shot === "late_cut") && effAx >= 0.08) {
      f4 *= 1.50 * shortSkillScale; f6 *= (it === "hard" ? 1.68 : 1.20) * shortSkillScale; fw *= (it === "hard" ? 1.02 : .92); fdTac = .76;
    } else if (shot === "punch" || shot === "loft") {
      f4 *= 1.38 * shortSkillScale; f6 *= (it === "hard" ? 1.55 : 1.15) * shortSkillScale; fw *= .94; fdTac = .82;
    } else if (shot === "drive" || shot === "sweep" || shot === "slog_sweep" || shot === "flick") {
      f4 *= .48; f6 *= .42; fw *= 1.55; fdTac = 1.22;
    }
  } else if (del === "full") { // Missed Yorker -> Low Full Toss: gift to loft or drive!
    if (shot === "def") { fw *= .75; }
    else if (shot === "cut" || shot === "late_cut" || shot === "upper_cut") {
      // Even a low full toss is awkward to square-cut unless wide outside off, but driving/lofting/flicking smashes it
      f4 *= (effAx > 0.28 ? 1.15 : 0.82); f6 *= 0.70; fw *= 1.15;
    } else {
      f4 *= 1.62 * Math.max(0.8, shortSkillScale); f6 *= (it === "hard" ? 1.92 : 1.40) * Math.max(0.8, shortSkillScale); fw *= .68; fdTac = .62;
    }
  } else if (del === "york") { // Toe-Crusher Yorker in the Blockhole!
    if (shot === "cut" || shot === "late_cut" || shot === "upper_cut" || shot === "pull" || shot === "hook") {
      // You CANNOT cut, late-cut, or pull a Yorker in the blockhole! The ball goes right under the angled bat into the stumps or edges to the keeper!
      // Only a soft-hands steer (it === "rot") on a wide outside-off yorker (effAx >= 0.36) by a skilled batter can squeeze it past backward point.
      if (shot === "late_cut" && it === "rot" && effAx >= 0.36 && bSk >= 84) {
        f4 *= 0.78; f6 *= 0.05; fw *= 1.18; fdTac = 1.05;
      } else {
        f4 *= 0.22; f6 *= 0.08; fw *= 2.15; fdTac = 1.40;
        m.ch._crossEdge = "york_cut";
      }
    } else if (shot === "sweep" || shot === "slog_sweep" || shot === "rsweep") {
      f4 *= .20; f6 *= .12; fw *= 2.50; fdTac = 1.42;
      m.ch._crossEdge = "york_sweep";
    } else if (shot === "heli" && shotProf(bat).heli && effAx <= 0.22) {
      f4 *= 1.24; f6 *= 1.32; fw *= .82;
    } else if ((shot === "scoop" || shot === "ramp") && (shotProf(bat).scoop || shotProf(bat).ramp) && Math.abs(effAx) <= 0.26) {
      f4 *= 1.16; f6 *= 1.18; fw *= 1.12;
    } else if (it === "hard") {
      f4 *= .68; f6 *= .25; fw *= 1.42;
    } else if (shot === "def" || (shot === "sdrive" && Math.abs(effAx) <= 0.24) || (shot === "flick" && effAx <= 0.14) || (shot === "drive" && effAx >= 0.12)) {
      // Digging out a yorker straight, squeezing through cover, or clipping off the toes with a straight bat
      f4 *= 1.04; fw *= .84;
    }
  } else if (del === "slow") { // Slower Ball Deception
    if (it === "hard" && !isShortBall) { f4 *= .72; f6 *= .60; fw *= 1.44; }
    else if (it === "neu" || it === "rot") { f4 *= 1.18; fw *= .86; }
  } else if (del === "googly" || (m.ch && m.ch.vtype === "carrom")) { // Mystery Turn (Googly / Carrom)
    if (it === "hard" && !isShortBall) { f4 *= .82; f6 *= .66; fw *= 1.40; }
    if ((shot === "sweep" || shot === "slog_sweep" || shot === "scoop") && !isShortBall) { fw *= 1.36; f4 *= .72; f6 *= .55; }
    else if (it !== "hard" && (shot === "drive" || shot === "cut")) { f4 *= 1.12; }
  }
  // v528: Pace-charging risk & wide outside-off reaching penalty
  if (!isSp && shot === "charge") {
    f6 *= (isShortBall || del === "york" ? 0.35 : 0.68);
    f4 *= (isShortBall || del === "york" ? 0.55 : 0.82);
    fw *= (isShortBall || del === "york" ? 1.85 : 1.48);
    fdTac *= 1.15;
  }
  if (rawAx >= 0.40 && !isDefOrLeave && shot !== "late_cut") {
    // Reaching way outside off (near/past wide tramline) kills six power and invites outside edges
    f6 *= 0.62; f4 *= 0.88; fw *= 1.28;
  }
  if (m.ch && m.ch._crossEdge === "exposed_stumps") {
    f6 *= 0.45; fw *= 1.25;
  }

  // 4. Anti-Cheat: Bowler Spot-Spamming & Leg-Stump Line Spam Penalty
  if (spotRep >= 1 && it !== "def" && it !== "leave") {
    const repBoost4 = spotRep >= 2 ? 1.22 : 1.10;
    const repBoost6 = spotRep >= 2 ? 1.25 : 1.12;
    const repDropW  = spotRep >= 2 ? 0.80 : 0.90;
    f4 *= repBoost4; f6 *= repBoost6; fw *= repDropW; fdTac *= (spotRep >= 2 ? 0.85 : 0.93);
  }
  if (rawAx <= -0.16 && it !== "def" && it !== "leave" && del !== "york" && del !== "bounce" && ayCur >= 0.15 && ayCur < 0.62) { /* v551: toe-crushers and bouncers at the body are not a gift */
    // Bowling on the pads / down leg is a natural gift for leg-side & straight strokes, and spamming leg line gets punished hard!
    if (isLegStroke || shot === "loft" || shot === "sdrive" || shot === "scoop" || shot === "ramp") {
      const padBoost4 = legLineRep >= 2 ? 1.35 : legLineRep === 1 ? 1.25 : 1.15;
      const padBoost6 = legLineRep >= 2 ? 1.35 : legLineRep === 1 ? 1.25 : 1.15;
      const padDropW  = legLineRep >= 2 ? 0.72 : legLineRep === 1 ? 0.80 : 0.88;
      f4 *= padBoost4; f6 *= padBoost6; fw *= padDropW; fdTac *= (legLineRep >= 2 ? 0.80 : 0.90);
    }
  }

  // 5. Anti-Exploit: Batter Shot-Spamming, 35-Deg Sector Toggling, Rolling Loft Spam & New-Batter Sight-In Realism
  if (it !== "def" && it !== "leave" && shot !== "def" && shot !== "leave") {
    const bHist = (inn.batShHist && inn.batShHist[bat]) || [];
    let shRep = 0, secRep = 0, loftWin = 0;
    const curW = m.ch && m.ch.wang;
    const curReg = SHOT_REG[shot] || "";
    const isPremed = ["sweep", "slog_sweep", "rsweep", "scoop", "ramp", "heli", "charge"].includes(shot);
    for (let idx = bHist.length - 1; idx >= 0; idx--) {
      const prev = bHist[idx];
      if (!prev || prev.shot === "def" || prev.shot === "leave") break;
      const sameSh = prev.shot === shot;
      // 16-deg sector cone catches true spam without punishing legitimate driving when bowler feeds outside off
      const sameAng = curW != null && prev.wang != null && Math.abs(((curW - prev.wang) % 360 + 540) % 360 - 180) <= 16;
      if ((isPremed && sameSh) || (sameSh && sameAng && spotRaw === 0)) shRep++;
      else break;
    }
    const last4B = bHist.slice(-4);
    for (const prev of last4B) {
      if (!prev) continue;
      if (prev.pwr === "hard" || ["scoop", "ramp", "heli", "slog_sweep", "rsweep", "charge"].includes(prev.shot)) loftWin++;
      if (curW != null && prev.wang != null && Math.abs(((curW - prev.wang) % 360 + 540) % 360 - 180) <= 16) secRep++;
    }
    const exactShRep = shRep;
    if (secRep >= 3 && it === "hard" && shRep < 2 && spotRaw === 0) shRep = 2;
    m.ch._batShRep = shRep;
    m.ch._batShExactRep = exactShRep;
    if (shRep >= 1) {
      if (isPremed) { /* v551: the longer the streak, the more the bowler and captain have it read */
        f4 *= (shRep >= 3 ? 0.42 : shRep >= 2 ? 0.50 : 0.76);
        f6 *= (shRep >= 3 ? 0.32 : shRep >= 2 ? 0.40 : 0.70);
        fw *= (shRep >= 3 ? 2.10 : shRep >= 2 ? 1.72 : 1.30);
        fdTac *= (shRep >= 2 ? 1.25 : 1.12);
      } else if (shRep >= 2) {
        const k = shRep >= 4 ? 2 : shRep - 2; /* 3rd same shot, 4th, 5th+ */
        f4 *= [0.76, 0.64, 0.55][k]; f6 *= [0.72, 0.60, 0.50][k]; fw *= [1.30, 1.60, 2.00][k]; fdTac *= [1.10, 1.16, 1.22][k];
      }
    }
    // Rolling 4-ball power/loft spam check (prevents human 1-0-1-0 alternating hard-swing exploit outside death overs)
    const isDeathOv = inn.so || inn.B >= TB(m, inn) * 0.80;
    if (!isDeathOv && it === "hard" && loftWin >= 3 && spotRaw === 0 && del !== "full") {
      f4 *= 0.82; f6 *= 0.78; fw *= 1.24;
    }
    // New-Batter Premeditated Novelty Sight-In Rule: trying a scoop/ramp/reverse-sweep on ball 1-2 carries extra risk
    const bFaced = (inn.bt && inn.bt[bat] && inn.bt[bat].b) || 0;
    if (bFaced < 2 && !isDeathOv && ["scoop", "ramp", "rsweep", "heli"].includes(shot)) {
      fw *= (bSk >= 90 ? 1.12 : 1.25);
      f6 *= 0.84;
    }
    // Footwork / Length-Read Mismatch against surprise yorker or bouncer (shared fairly by Human & AI)
    if (m.ch && m.ch._lenMisread) {
      f4 *= 0.72; f6 *= 0.62; fw *= 1.28; fdTac *= 1.12;
    }
  }

  if (it === "neu" && !isShortBall) f6 *= .08; // Ground (4s): keeps normal balls along the carpet, but short balls can still fly for 6!
  const clT = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  { /* shot-fit rules: the shot he picked against the ball that came */
    const effFt = (shot === "charge" && !(m.ch && m.ch.foot)) ? 2 : (m.ch && m.ch.foot) || 0;
    const ayFt = m.ch && m.ch.ay != null && isFinite(m.ch.ay) ? fwAy(+m.ch.ay, effFt, isSp) : null; /* v363/v528: charge enforces step-out footwork */
    const zTac = del === "full" ? "ft" : ayFt != null ? (isSp ? (ayFt < 0.16 ? "york" : ayFt < 0.30 ? "full" : ayFt < 0.44 ? "good" : "short") : lenZone(ayFt)) : null;
    const lv = Math.min(shotLevel(shot, del, zTac, ln3, isSp, shotProf(bat), chkAx, rawAx), footCap(effFt, m.ch && m.ch.ay != null ? +m.ch.ay : null, isSp)), fm = FITMUL[lv] || FITMUL[1]; if (m.ch) m.ch._fit = lv;
    if (lv >= 2) fdTac *= 0.86;
    const starBoost = clamp((bSk - 82) * 0.015 + Math.max(0, skDiff) * 0.06, -0.08, 0.28);
    const highCeil = isShortBall || spotRep >= 2;
    const maxF4 = (highCeil ? 1.85 : 1.38) + starBoost, maxF6 = (highCeil ? 1.95 : 1.40) + starBoost;
    f4 = clT(f4, .18, maxF4) * fm[0]; f6 = clT(f6, .04, maxF6) * fm[1]; fw = clT(fw, .62, 2.45) * fm[2];
    /* v401 Field-Plan Synergy: reward smart captaincy matching delivery plan to fielders */
    {
      const spArr = (inn && Array.isArray(inn.spots)) ? inn.spots.map(s => String(s).toLowerCase()) : [];
      const hasSp = re => spArr.some(s => re.test(s));
      const fldNow = (inn && inn.fld) || "bal";
      const swNow = (m.ch && m.ch.sw) || "";
      if (isShortBall && (hasSp(/square|fine|short[- ]leg|midwicket/) || fldNow === "att" || fldNow === "death")) { fw *= 1.13; f6 *= 0.91; }
      else if (!isSp && (del === "good" || del === "full") && (swNow === "out" || swNow === "seam") && (hasSp(/slip|gully|third/) || fldNow === "att")) { fw *= 1.12; }
      else if ((del === "york" || del === "slow" || del === "googly" || del === "arm") && (hasSp(/long[- ]on|long[- ]off/) || fldNow === "def" || fldNow === "death")) { f6 *= 0.86; fw *= 1.10; }
      const wAngNow = m.ch && m.ch.wang != null ? ((m.ch.wang % 360) + 360) % 360 : null;
      if (it === "hard" && wAngNow != null && wAngNow >= 145 && wAngNow <= 215 && (hasSp(/long[- ]on|long[- ]off/) || fldNow === "def" || fldNow === "death")) { f6 *= 0.80; fw *= 1.16; }
    }
    /* Fair Autopilot 30% step-down disabled: Stand-In Auto-AI plays at full strength */
    return [clT(f4, .10, (highCeil ? 1.95 : 1.45) + starBoost), clT(f6, .02, (highCeil ? 2.05 : 1.48) + starBoost), clT(fw, .75, 2.95), clT(fdTac, .58, 1.55)]; }
}
/* form: new batters are shaky, set batters dangerous; bowlers grow with wickets and wobble after an expensive over */
const overRuns = inn => (inn.ov || []).reduce((a, x) => a + (x==="nb+1+W"||x==="2+W"?2:x==="nb+W"||x==="1+W"?1:x === "wd" || x === "nb" ? 1 : /^nb\+(\d+)$/.test(String(x)) ? 1 + (+RegExp.$1) : /^\d$/.test(String(x)) ? +x : 0), 0);
function batForm(inn, i) { const B = inn.bt[i]; if (!B) return 0; return B.b < 3 ? (inn.B >= (inn.so ? 0 : inn.tb80 || 1e9) ? -1 : -4) : Math.min(4, (B.b - 3) * .4) + (B.r >= 30 ? 1 : 0); }
function bowlForm(inn, i) { const W = inn.bw[i]; if (!W) return 0; const or = overRuns(inn); const eco = W.b >= 6 ? (W.r * 6 / W.b) : 0; const prevPen = eco >= 13 ? 2 : eco >= 10.5 ? 1 : 0; return Math.min(4, W.w * 2) - Math.max(prevPen, or >= 16 ? 3 : or >= 10 ? 1.5 : 0); }
const XTRA = { york: .028, bounce: .034, good: .012, slow: .016, wide: .075, stock: .010, flight: .015, arm: .012, googly: .022 }; // realistic IPL extra rates
const HOW = {
  full: { caught: 44, cb: 16, bowled: 22, lbw: 15, runout: 3 },
  york: { bowled: 42, lbw: 32, caught: 22, runout: 4 }, bounce: { caught: 85, bowled: 12, runout: 3 }, good: { cb: 38, caught: 40, bowled: 10, lbw: 12 },
  slow: { caught: 72, cb: 6, bowled: 10, lbw: 8, runout: 4 }, wide: { cb: 56, caught: 38, bowled: 6 }, stock: { caught: 48, cb: 12, lbw: 14, bowled: 11, stumped: 12, runout: 3 },
  flight: { stumped: 24, caught: 52, cb: 8, bowled: 13, runout: 3 }, arm: { lbw: 24, bowled: 18, caught: 44, cb: 6, stumped: 5, runout: 3 }, googly: { bowled: 22, lbw: 20, stumped: 16, cb: 8, caught: 34 }
};
const SHOT = {
  full: ["helps the full toss away", "smacks the full toss through the covers"],
  york: ["squeezes it past the keeper", "digs it out and it races away", "drives on the up"], bounce: ["pulls it hard", "hooks it", "upper-cuts it"],
  good: ["drives through the covers", "punches it down the ground", "flicks it off the pads"], slow: ["waits for it and lofts", "picks the slower one and launches"],
  wide: ["slashes it over point", "cuts it hard", "reaches out and drives"], stock: ["sweeps it fine", "drives inside out", "works it through midwicket"],
  flight: ["dances down the track", "gets to the pitch and lofts"], arm: ["rocks back and pulls", "punches it off the back foot"], googly: ["reads the wrong'un and smashes it", "picks it from the hand"]
};
const SIXSHOT = { full: ["gets a juicy full toss and smashes it"], york: ["gets under the full one and sends it"], bounce: ["hooks it", "pulls it flat"], good: ["clears the front leg and smashes it", "lofts it cleanly"], slow: ["waits, waits and launches it"], wide: ["slaps it", "goes over the top, sending it"],
  stock: ["slog-sweeps it", "lofts it"], flight: ["dances down and launches it", "gets to the pitch and deposits it"], arm: ["picks the length early and hammers it"], googly: ["reads the wrong'un and smashes it"] };
const SIXAT = ["over long-on", "over deep midwicket", "into the stands at cow corner", "over long-off", "high over square leg", "onto the roof!"];

const CAL = [.80, .98]; // 50/50 bat-vs-ball calibration (~8.8-9.6 RPO & ~2.6-3.2 wickets per 5 overs)
/* Yorker spam: the first two yorkers in the recent balls are free (cutter yorker, slower yorker, express yorker all count as one length), every extra one gets read by the batters and is harder to land. */
function yorkExtra(m, inn, bowl) { if (inn.so || inn.B >= TB(m, inn) * .8) return 0; /* at the death yorkers are the right ball: the ratings decide */
  const key = "york@" + ((m.ch && m.ch.vtype) || ""), prior = (inn.vh && inn.vh[bowl] || []).filter(x => x === key).length, free = special(bowl) && special(bowl).d === "york" ? 3 : 2; // the SAME yorker (same variation) again and again gets read; a specialist gets more leeway
  return Math.max(0, prior - (free - 1)); }
/* ONE live rating per player: base + (career evolution + tournament rating + form - tiredness), the whole swing capped at +/-LIVE_CAP.
   m.lv is fixed when the match starts and is the same number the app shows. Outside a tournament only the career evolution applies. */
const LIVE_CAP = 6;
function liveDelta(m, i) { const e = m && m.lv && m.lv[i]; return e || [evoBatDelta(i), evoBowlDelta(i)]; }
function liveFor(t, i) { /* [bat, bowl] live swing for a player in tournament t */
  const rd = (t && t.rDelta && t.rDelta[i]) || [0, 0], f = (t && t.fbw && t.fbw[i]) || [0, 0], tr = t && t.tired && t.tired[i] ? 1 : 0, cg = (t && t.coach && t.coach.g && t.coach.g[i]) || [0, 0];
  return [+clamp(evoBatDelta(i) + (rd[0] || 0) + (cg[0] || 0) + (f[0] || 0) * 3, -LIVE_CAP, LIVE_CAP).toFixed(1), +clamp(evoBowlDelta(i) + (rd[1] || 0) + (cg[1] || 0) + (f[1] || 0) * 3 - tr * 2.5, -LIVE_CAP, LIVE_CAP).toFixed(1)]; // form worth up to +/-3 rating
}
function effBatRating(m, inn, bat) {
  const sk = devSkills(bat);
  const spinBoost = (inn && inn.bow != null && isSpin(inn.bow)) ? ((sk.spin_reading || 0) / 20) * 0.5 : 0;
  const rotBoost = (((sk.power_hitting || 0) + (sk.strike_rotation || 0)) / 20) * 0.22;
  return clamp(baseBatSkill(bat) + liveDelta(m, bat)[0] + (inn && inn.bt ? batForm(inn, bat) * 0.5 : 0) + spinBoost + rotBoost, 28, 98);
}
function effBowlRating(m, inn, bowl) {
  const sk = devSkills(bowl);
  const moveBoost = (((sk.yorker_accuracy || 0) + (sk.swing_seam || 0) + (sk.slower_ball || 0)) / 20) * 0.20;
  return clamp(baseBowlSkill(bowl) + liveDelta(m, bowl)[1] + (inn && inn.bw ? bowlForm(inn, bowl) * 0.5 : 0) + moveBoost, 25, 98);
}
const pwl = (x, pts) => { /* smooth piecewise-linear lookup: pts = [[x0, y0], [x1, y1], ...] */ if (x <= pts[0][0]) return pts[0][1]; for (let k = 1; k < pts.length; k++) if (x <= pts[k][0]) { const a = pts[k - 1], b = pts[k]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return pts[pts.length - 1][1]; };
/* would this ball count as repeating the same spot / same variation-length (the anti-spam rule in ballProbs)? */
function spamRiskOf(inn, bow, ax, ay, vt, del) {
  if (del === "york" || ay < 0.15 || ay >= 0.32 || Math.abs(ax) > 0.45) return false; /* v551: repeating a yorker or a good/hard length is good bowling */
  const h = (inn.spotHist && inn.spotHist[bow]) || []; let rep = 0, vw = 0;
  for (let k = h.length - 1; k >= 0; k--) { const p = h[k]; if (!p) break; const sv = (p.vtype || p.del) === vt;
    if (sv && Math.abs(ax - p.ax) <= 0.22 && Math.abs(ay - p.ay) <= 0.18) rep++; else break; }
  for (const p of h.slice(-4)) if (p && (p.vtype || p.del) === vt && Math.abs(ay - p.ay) <= 0.20 && Math.abs(ax - p.ax) <= 0.30) vw++;
  return rep >= 1 || vw >= 2;
}
function ballProbs(m, inn, bat, bowl, intent, del, eff, ln) {
  eff = eff || del;
  inn.tb80 = TB(m, inn) * .8; // death overs start here (new batters get in quicker)
  const RM = realMul(m, inn, bat, bowl, intent, del, eff, ln); m._why = RM.why;
  const b = BASE[intent], dm = DMUL[eff], mu = (MATCHUP[eff] || {})[intent] || [1, 1, 1, 1];
  const F = FIELD[inn.fld] || FIELD.bal, fm = F.m, fo = F[intent] || [fm[0], fm[1], fm[2]];
  // Unified Live (Rating + Form) Matchup: equal ratings (effBat === effBowl -> d === 0) give a pure 50/50 contest decided by shot vs ball tactics!
  const rawBsk = effBatRating(m, inn, bat), rawWsk = effBowlRating(m, inn, bowl);
  const dMin = pwl(rawBsk, [[60, -2.85], [70, -2.05], [80, -1.45]]);
  const d = clamp((rawBsk - rawWsk) / 11.5, dMin, 2.25);
  const hist = inn.dh[bowl] || [];
  let rep = 0; for (let k = hist.length - 1; k >= 0 && hist[k] === del; k--) rep++;
  const overLim = (del === "good" || del === "stock") ? .65 : .34;
  const over = hist.length >= 3 ? Math.max(0, hist.filter(x => x === del).length / hist.length - overLim) : 0;
  const pb = Math.min(1.40, (rep >= 2 ? 1.18 : rep === 1 ? 1.05 : 1) * (1 + .45 * over)), pw = Math.max(.65, (rep >= 2 ? .82 : rep === 1 ? .95 : 1) * (1 - .45 * over));
  const yx = del === "york" ? yorkExtra(m, inn, bowl) : 0, pred = [Math.min(1.75, pb * (1 + .14 * yx)), Math.min(1.75, pb * (1 + .14 * yx)), Math.max(.50, pw * (1 - .1 * yx))];
  const balls = TB(m, inn), pp = !inn.so && inn.B < balls * .3, death = inn.so || inn.B >= balls * .8;
  let f4 = dm[0] * mu[0] * fo[0] * Math.exp(.28 * d) * pred[0] * (pp ? 1.10 : death && (intent === "agg" || intent === "hard") ? 1.06 : 1);
  let f6 = dm[1] * mu[1] * fo[1] * Math.exp(.30 * d) * pred[1] * (death ? (intent === "agg" || intent === "hard" ? 1.22 : 1.12) : 1.02);
  const wExp = (d < 0 && (intent === "def" || intent === "neu")) ? (intent === "def" ? -.16 : -.24) : -.38;
  let fw = dm[2] * mu[2] * fo[2] * Math.exp(wExp * d) * pred[2] * (death ? 1.12 : 1);
  f4 *= RM.a[0] * CAL[0]; f6 *= RM.a[1] * CAL[0]; fw *= RM.a[2] * CAL[1];
  { const bSk = devSkills(bat), wSk = devSkills(bowl);
    /* v450: properly scale 0-100 drill mastery (divide by 20) + wire 4 Batting & 4 Bowling sub-stats + Phase Tag + Pre-Match Scout Edge */
    if ((intent === "agg" || intent === "hard") && bSk.power_hitting > 0) { const ph = 1 + Math.min(0.08, (bSk.power_hitting / 20) * 0.015); f4 *= ph; f6 *= ph; }
    if (isSpin(bowl) && bSk.spin_reading > 0) { fw *= Math.max(0.88, 1 - (bSk.spin_reading / 20) * 0.022); }
    if (eff === "york" && wSk.yorker_accuracy > 0) { fw *= 1 + Math.min(0.10, (wSk.yorker_accuracy / 20) * 0.02); f4 *= Math.max(0.90, 1 - (wSk.yorker_accuracy / 20) * 0.02); }
    if ((eff === "slow" || eff === "googly" || eff === "arm") && wSk.slower_ball > 0) { fw *= 1 + Math.min(0.10, (wSk.slower_ball / 20) * 0.02); }
    if (wSk.line_control > 0) { const lc = Math.min(0.06, (wSk.line_control / 20) * 0.012); f4 *= 1 - lc; f6 *= 1 - lc * 0.8; }
    if (death && bSk.finishing_drills > 0) { const fd = Math.min(0.07, (bSk.finishing_drills / 20) * 0.014); f6 *= 1 + fd; fw *= 1 - fd * 0.7; }

    // 4 Batting (tim, pow, spn, fin) & 4 Bowling (mov, ctl, var, clu) sub-stat flavor around each player's own headline Bat/Bowl
    const bSub = getSubStats(bat).bat, wSubObj = getSubStats(bowl), wSub = wSubObj.bowl;
    const bBase = baseBatSkill(bat), wBase = baseBowlSkill(bowl);
    const dPow = clamp((bSub.pow - bBase) / 10, -1.2, 1.4);
    const dTim = clamp((bSub.tim - bBase) / 10, -1.2, 1.4);
    const dSpn = clamp((bSub.spn - bBase) / 10, -1.2, 1.4);
    const dFin = clamp((bSub.fin - bBase) / 10, -1.2, 1.4);
    const dMov = clamp((wSub.mov - wBase) / 10, -1.2, 1.4);
    const dCtl = clamp((wSub.ctl - wBase) / 10, -1.2, 1.4);
    const dVar = clamp((wSub.var - wBase) / 10, -1.2, 1.4);
    const dClu = clamp((wSub.clu - wBase) / 10, -1.2, 1.4);

    if (intent === "hard" || intent === "agg") f6 *= 1 + dPow * 0.09; // Power separates Russell/Pollard sixes from anchors
    f4 *= 1 + dTim * 0.06; fw *= 1 - dTim * 0.05; // Timing finds gaps and resists edges
    if (isSpin(bowl)) { f4 *= 1 + dSpn * 0.06; f6 *= 1 + dSpn * 0.06; fw *= 1 - dSpn * 0.07; }
    if (death) { f6 *= 1 + dFin * 0.08; fw *= 1 - dFin * 0.06; }

    fw *= 1 + dMov * 0.07; // Pace/Turn bite creates wickets/edges
    f4 *= 1 - dCtl * 0.07; f6 *= 1 - dCtl * 0.06; // Control squeezes economy (Umran vs Narine/McGrath)
    if (eff === "york" || eff === "slow" || eff === "googly" || eff === "carrom" || eff === "arm" || eff === "bounce") {
      fw *= 1 + dVar * 0.08; f6 *= 1 - dVar * 0.07; // Variations & deception
    }
    if (death) { f6 *= 1 - dClu * 0.08; fw *= 1 + dClu * 0.07; } // Death/Clutch composure

    // Bowling Phase Role synergy (PP / MID / DEATH): zero-sum in-phase bonus vs out-of-phase penalty
    const bPh = wSubObj.phase;
    const inPh = (pp && bPh === "PP") || (!pp && !death && bPh === "MID") || (death && bPh === "DEATH");
    if (inPh) { f4 *= 0.98; f6 *= 0.98; fw *= 1.03; } else { f4 *= 1.04; f6 *= 1.04; fw *= 0.96; }
    // v450 T20 scoring balance lift after realistic AR batting decoupling
    f4 *= 1.12; f6 *= 1.10; fw *= 0.94;
    // Optional 1-match Pre-Match Opposition Scouting tactical edge (+1.0 effective edge)
    if (m && m.scoutEdge) {
      if (m.scoutEdge.batSide === inn.bat) { f4 *= 1.03; f6 *= 1.03; fw *= 0.97; }
      if (m.scoutEdge.bowlSide === inn.bowl) { f4 *= 0.97; f6 *= 0.97; fw *= 1.03; }
    }
  }
  if (m.fc) fw *= FC_FW; else if (!inn.so && m.ov >= 10) fw *= m.ov >= 20 ? .85 : .93; // longer formats: ten wickets have to last, so each ball is a little less likely to take one (far fewer sides bowled out early)
  { // swinging every ball is a gamble: bowlers read it. The more balls in a row a batter goes hard, the likelier he holes out and the fewer clean connections
    const ihAll = inn.ih || [], pfx = bat + ":", ihB = ihAll.filter(x => x.startsWith(pfx)).map(x => x.slice(pfx.length));
    let st = 0; for (let k = ihB.length - 1; k >= 0 && ihB[k] === intent; k--) st++;
    const last4I = ihB.slice(-4), hard4 = last4I.filter(x => x === "hard").length, atk4 = last4I.filter(x => x === "hard" || x === "agg").length;
    if (!death && intent === "hard" && (st >= 2 || hard4 >= 3)) {
      const s2 = Math.min(Math.max(st - 1, hard4 - 2), 4);
      fw *= 1 + .16 * s2; f4 *= 1 - .03 * s2; f6 *= 1 - .04 * s2;
    } else if (!death && intent === "agg" && (st >= 2 || (atk4 >= 3 && hard4 >= 1))) {
      const s2 = Math.min(Math.max(st - 1, atk4 - 2), 4);
      fw *= 1 + .12 * s2; f6 *= 1 - .04 * s2;
    }
  }
  const SM = styleMul(bat, bowl);
  // Dampen styleMul so career SR/Econ nuances add flavor (+/-12%) without overriding live Rating + Form!
  f4 *= Math.pow(SM[0], 0.42); f6 *= Math.pow(SM[0], 0.42); fw *= Math.pow(SM[1], 0.48); m._s1 = Math.pow(SM[2], 0.5);
  // Tailender vs Specialist Floor/Ceiling (based on live effBatRating & effBowlRating)
  // smooth slopes (no cliffs): a live rating that moves a point or two must never flip a batter into a tail-ender
  f4 *= pwl(rawBsk, [[42, 0.32], [55, 0.52], [65, 0.76], [74, 1]]); f6 *= pwl(rawBsk, [[42, 0.04], [55, 0.22], [66, 0.60], [74, 1]]); { const tfw = pwl(rawBsk, [[52, 1.40], [64, 1.18], [74, 1]]); fw *= intent === "def" ? Math.sqrt(tfw) * .8 + .2 : tfw; } // a tail-ender who just blocks is much harder to remove than one who swings
  f4 *= pwl(rawWsk, [[72, 1.08], [78, 1], [87, 0.94], [93, 0.89]]); f6 *= pwl(rawWsk, [[78, 1], [87, 0.93], [93, 0.85]]); fw *= pwl(rawWsk, [[72, 0.90], [78, 1], [87, 1.10], [93, 1.24]]);
  const isTacShort = !!(m.tac && m.ch && ((isSpin(bowl) && m.ch.ay != null && m.ch.ay >= 0.44) || (!isSpin(bowl) && (eff === "bounce" || (m.ch.ay != null && m.ch.ay >= 0.60)))));
  const spRep = (m.tac && m.ch && m.ch._spotRep) || 0;
  const starCap = clamp(1 + Math.max(0, rawBsk - 82) * 0.012 + Math.max(0, d) * 0.04, 1.0, 1.22);
  const spCapMul = (spRep >= 2 ? 1.40 : spRep === 1 ? 1.18 : 1.0) * starCap;
  if (intent === "def") { f4 = Math.min(f4, 0.95); f6 = 0; }
  else if (isTacShort) { f4 = Math.min(f4, (rawBsk >= 80 ? 1.75 : 1.15) * spCapMul); f6 = Math.min(f6, (m.ch.pwr === "neu" ? 1.15 : (rawBsk >= 80 ? 1.85 : 0.78)) * spCapMul); }
  else if (intent === "neu") { f4 = Math.min(f4, 1.35 * spCapMul); f6 = 0; } /* v450: neutral ground shots never clear the rope for six */
  else { f4 = Math.min(f4, 1.45 * spCapMul); f6 = Math.min(f6, m.tac && m.ch && m.ch.pwr === "neu" ? (.10 * spCapMul) : (1.48 * spCapMul)); }
  if (spRep >= 2 && intent !== "def") {
    // spotRep already scaled f4/f6/fw cleanly inside realMul(); only enforce the 3-in-a-row floor here (no double-dipping!)
    f4 = Math.max(f4, 1.02); if (intent === "hard") f6 = Math.max(f6, 0.90); fw = Math.min(fw, 0.92);
  }
  const fd = dm[3] * mu[3] * fm[3] * RM.a[3], run = Math.max(.58, Math.min(1.30, 1 + .18 * d)) * (m._s1 || 1) * (isTacShort && intent !== "def" && rawBsk >= 75 ? 0.76 : 1);
  const badShotRisk = !!(m.tac && m.ch && (m.ch._crossEdge || (m.ch._batShRep && m.ch._batShRep >= 2)));
  const streakCap = m.tac && m.ch && m.ch._batShRep >= 3 ? (m.ch._batShRep >= 4 ? 1.45 : 1.2) : 1; /* v551: long streaks lift the wicket cap */
  const wCap = streakCap * ((m.tac && m.ch && m.ch.pwr === "neu") ? (badShotRisk ? .20 : rawBsk < 68 ? .135 : .092) : ({ def: .028, neu: .062, agg: (badShotRisk ? .20 : .125), hard: (rawBsk < 68 ? .24 : badShotRisk ? .22 : .155) }[intent] || .4));
  const b6Eff = (isTacShort && intent === "agg" && m.ch && m.ch.pwr === "neu" && rawBsk >= 78) ? 0.075 : b[6];
  const p = { 4: b[4] * f4, 6: b6Eff * f6, w: Math.min(wCap, b.w * fw), 1: b[1] * run * fm[4], 2: b[2] * run * fm[5], 3: b[3] * run };
  p.d = Math.max(.06, b.d * fd);
  if (m.tac && m.ch && m.ch._gapRun && intent !== "def") { const g = m.ch._gapRun, o = p[1] + p[2] + p[3]; p[1] *= g[0]; p[2] *= g[1]; p[3] *= g[2]; p.d += Math.max(0, o - p[1] - p[2] - p[3]); } /* stopped runs become dots; boundary and wicket odds unchanged */
  try { cApply(m, inn, p); } catch (e) { } /* v552 coach plans */ /* v551: aimed straight at a fielder */
  if (m.venue && m.venue.six && m.venue.six !== 1) { const v = m.venue.six; p[6] *= v; p[4] *= 1 + (1 - v) * .5; } // ground size: Chinnaswamy's short boundaries vs Jaipur's big ones
  /* v342: new-batter 3-ball settle curve (non-death) + exposed_stumps yorker six cap */
  const batRec = inn.bt && inn.bt[bat];
  if (batRec && (batRec.b || 0) < 3 && !death && intent !== "def") { const stF = 0.84 + (batRec.b || 0) * 0.05; p[4] *= stF; p[6] *= stF * 0.92; }
  if (m.ch && m.ch._crossEdge === "exposed_stumps" && del === "york") { p[6] = 0; p[4] *= 0.35; p.w = Math.min(0.45, p.w * 1.45); }
  if (del === "york" && eff !== "ft" && intent !== "hard" && !(m.ch && m.ch.pwr === "hard")) { if (p[6] > 0) { p[4] += p[6] * .45; p[1] += p[6] * .55; p[6] = 0; } }
  if (intent === "hard" && p[6] > 0) { // full power should FEEL like six-hitting: when a lofted shot comes off it usually clears the rope. More sixes, fewer fours,
    // the same runs on average (6 x extra sixes = 4 x fewer fours, the rest become dots) and the same wicket risk, so the balance does not move
    const s0 = p[6], f0 = p[4], s1 = s0 * 1.32, f1 = Math.max(0, f0 - (s1 - s0) * 1.5); p[6] = s1; p[4] = f1; p.d += Math.max(0, (s0 + f0) - (s1 + f1));
  }
  /* v266 six calibration: IPL matches see ~15-18 sixes; the stacked shot/length/field factors above left only ~4. Lift every six chance by the same
     factor (the share of a ball's outcomes, so dots/fours/wickets shrink in proportion) - the shot-vs-length logic and its ordering stay exactly as they were */
  const isHumBat = !!(m.tac && m.ch && !m.ch.autoBat && !m.ch.aiAim);
  const pw6 = m.tac && m.ch ? m.ch.pwr : null;
  if (intent !== "def" && p[6] > 0 && pw6 !== "neu" && pw6 !== "rot") p[6] = Math.min(.42, p[6] * SIX_CAL); /* only a real lofted swing gets the six lift */
  if (intent === "neu" || pw6 === "neu" || pw6 === "rot") { /* v450: neutral/rotate ground shots never go for six (convert any residual into ground fours) */
    if (p[6] > 0) { p[4] += p[6] * .75; p[1] += p[6] * .25; p[6] = 0; }
  }
  { /* v298: wicket chance by the length that actually arrived (real IPL: full ~5.8%, good ~5.0%, yorker ~4.8%, short ~4.2%, bouncer ~6.6% a ball) */
    const ayL = m.ch && m.ch.ay != null && isFinite(m.ch.ay) ? +m.ch.ay : null;
    if (m.tac && ayL != null) { const zL = isSpin(bowl) ? (ayL < 0.16 ? "york" : ayL < 0.30 ? "full" : ayL < 0.46 ? "good" : "short") : lenZone(ayL); const lw = LENW[zL === "ft" ? "full" : zL]; if (lw) p.w *= lw; }
  }
  if (!m.tac) { /* non-tactics matches: overall scoring shape */
    p[6] *= AIK.k6; p[4] *= AIK.k4; p[1] *= AIK.k1; p[2] *= AIK.k2; p.d *= AIK.kd; p.w *= AIK.kw;
  }
  let fitLv = 1;
  if (m.tac && m.ch && m.ch.pwr && m.ch.shot && intent !== "def") {
    /* v448 FAIR-PLAY SHOT vs BALL (shared by BOTH Human & AI): delicate dabs (late_cut/leg_glance) never clear the rope,
       blockhole yorkers resist sixes, and clean hard swings share the same realistic IPL six/four ceilings for Human & AI */
    const sh = m.ch.shot, sp = isSpin(bowl), ay = m.ch.ay != null && isFinite(m.ch.ay) ? +m.ch.ay : null;
    const rawAx = m.ch.ax != null && isFinite(m.ch.ax) ? +m.ch.ax : (m.ch.line === "off" ? 0.24 : m.ch.line === "leg" ? -0.22 : 0);
    const eAx = rawAx - (Number(m.ch.stance) || 0) * 0.85 + arrShift(m, bowl, ay, bat);
    const ln3 = eAx > 0.14 ? "off" : eAx < -0.14 ? "leg" : "st";
    const rawSh = m.ch.rawShot || sh;
    const effFtB = (rawSh === "charge" && !m.ch.foot) ? 2 : (m.ch.foot || 0);
    const ayJ = ay == null ? null : fwAy(ay, effFtB, sp); /* v363/v528: footwork changes length (never lifts yorker into full) */
    const isFullToss = del === "full" || eff === "full" || eff === "ft";
    const z = isFullToss ? "ft" : (ayJ == null ? null : sp ? (ayJ < 0.16 ? "york" : ayJ < 0.30 ? "full" : ayJ < 0.44 ? "good" : "short") : lenZone(ayJ));
    fitLv = Math.min(shotLevel(rawSh, del, z, ln3, sp, shotProf(bat), eAx, rawAx), rawSh !== sh ? 0 : 2, dirFit(m.ch.wang, isFullToss ? 0.02 : ayJ, eAx, sp, m.ch.pwr, rawSh), footCap(effFtB, ay, sp));
    m.ch._fit = fitLv;
    const shortB = !isFullToss && ay != null && (sp ? ay >= 0.46 : ay >= 0.58);
    const SIXK = { def: 0, late_cut: 0, leg_glance: 0, punch: 0, on_drive: 0, off_drive: 0, /* v450/v528: ground drives/blocks cap sixes; drives favor 4s over 6s */ drive: .65, sdrive: .65, inside_out: .74, cut: shortB ? .55 : .18, upper_cut: shortB ? 1 : .22, flick: .75, sweep: .65, rsweep: sp ? .78 : .40, ramp: .85, scoop: .85 };
    let k6 = SIXK[sh] != null ? SIXK[sh] : 1;
    if (!sp && !shortB && !isFullToss && ay != null && ay >= 0.34 && ["loft", "drive", "sdrive", "charge", "pull", "hook", "heli", "flick"].includes(sh)) k6 *= .80; /* good-length pace is tough to clear the rope */
    const spVar = sp && (del === "googly" || m.ch.vtype === "carrom" || del === "arm" || m.ch.vtype === "arm");
    if (sp && !shortB && spVar) k6 *= (del === "arm" || m.ch.vtype === "arm") ? .78 : .68; /* v449/v528: mystery spin resists sixes */
    if (fitLv <= 0) k6 *= fitLv < 0 ? .25 : .68;
    const lost6 = p[6] * (1 - k6); p[6] *= k6; p[4] += lost6 * .45; p.d += lost6 * .55;
    if (fitLv <= 0) { const wm = fitLv < 0 ? 1.24 : 1.06; p.w *= wm; p[4] *= fitLv < 0 ? .68 : .90; }
    { // v528: Apply clean-read boundary conversion BEFORE IPL per-ball ceilings so ceilings hold realistically!
      const pw0 = m.ch.pwr, bad = fitLv < 0 ? 2 : fitLv === 0 ? 1 : 0;
      if (bad === 0 && !badShotRisk) {
        const rrrH = (m.cur === 1 && inn.B < TB(m, inn)) ? (((m.tgt || m.inn[0].R + 1) - inn.R) * 6 / Math.max(1, TB(m, inn) - inn.B)) : 0;
        const chaseBoost = rrrH >= 9.5 ? 1.08 : 1.0;
        if (pw0 === "hard") { p[6] *= 1.32 * chaseBoost; p[4] *= 1.24; p.d *= 0.80; }
        else if (pw0 === "neu") { p[4] *= 1.65; p[6] *= 1.15; p.d *= 0.78; }
        else if (pw0 === "rot") { p[1] *= 1.16; p.d *= 0.86; }
      }
      if (intent === "def" && isFullToss) { p[4] *= 0.25; p.d += p[4] * 1.5; }
    }
    { // v518 + v528: realistic dynamic wicket ceiling (never flattens swing/pitch/googly/charge/field danger to 10.5%)
      const ce = m.ch && m.ch._crossEdge;
      if (ce === "wide_off_to_leg") { p.w *= 1.32; p[4] *= 0.80; p[6] *= 0.60; }
      else if (ce === "off_to_leg") { p.w *= 1.20; p[4] *= 0.90; p[6] *= 0.78; }
      const crossCap = ce === "wide_off_to_leg" ? 0.30 : ce === "off_to_leg" ? 0.25 : null;
      const finalWCap = intent === "def" ? 0.032 : intent === "neu" ? (crossCap ? Math.min(crossCap, 0.14) : 0.085) : (crossCap || (badShotRisk ? 0.24 : 0.22));
      p.w = Math.min(p.w, finalWCap);
    }
    { /* v449/v528 fair IPL per-ball ceilings (now enforced AFTER hard-swing conversion) */
      const Lz = isFullToss ? "F" : ay == null ? "G" : sp ? (ay < 0.16 ? "Y" : ay < 0.30 ? "F" : ay < 0.46 ? "G" : "S") : (ay < 0.15 ? "Y" : ay < 0.35 ? "F" : ay < 0.60 ? "G" : ay < 0.80 ? "S" : "B");
      const skillEdge = clamp((rawBsk - rawWsk) * 0.0045 + (rawBsk - 85) * 0.002, -0.055, 0.065);
      const spVarTrim = spVar && !shortB ? -0.045 : 0;
      const baseC6 = ({ Y: (rawSh === "heli" || rawSh === "scoop") ? .12 : .05, F: isFullToss ? .34 : .25, G: sp ? .18 : .17, S: .25, B: .16 })[Lz] + spVarTrim;
      const isYork = !isFullToss && (Lz === "Y" || del === "york");
      const c6 = (isYork && m.ch.pwr !== "hard" && intent !== "hard") ? 0
        : fitLv < 0 ? (isYork ? 0 : .025)
        : fitLv === 0 ? (isYork ? 0 : (m.ch.pwr === "hard" ? .08 : .025))
        : (m.ch.pwr === "hard" ? Math.max(.025, baseC6 + (isYork ? Math.min(skillEdge, 0.025) : skillEdge)) : .04);
      const c4 = m.ch.pwr === "hard" ? .26 : Math.max(.10, ({ Y: .14, F: .26, G: sp ? .20 : .18, S: .24, B: .14 })[Lz] + skillEdge);
      let t = 0; for (const k in p) t += p[k];
      if (t > 0 && p[6] / t > c6) { const x = c6 * t; const ex = p[6] - x; p[6] = x; p[4] += ex * .35; p.d += ex * .35; p[1] += ex * .3; }
      t = 0; for (const k in p) t += p[k];
      if (t > 0 && p[4] / t > c4) { const x = c4 * t; const ex = p[4] - x; p[4] = x; p[1] += ex * .55; p[2] += ex * .2; p.d += ex * .25; }
    }
  }
  if (m.tac && m.ch && intent === "def" && m.ch.pwr !== "leave") { /* v448: defensive block edge/LBW floor applies equally to Human & AI */
    let t = 0; for (const k in p) t += p[k];
    const fl = .015 + (m.ch.sw === "out" || m.ch.sw === "in" || m.ch.sw === "turnAway" || m.ch.vtype === "googly" || m.ch.vtype === "carrom" ? .008 : 0);
    if (t > 0 && p.w / t < fl) p.w = fl * (t - p.w) / (1 - fl);
  }
  if (m.tac && m.ch && m.ch.pwr) { /* v528: dynamic fair wicket cap — preserves pitch, swing, variation, field, wide-off & pace-charge danger */
    const pw0 = m.ch.pwr, weak = rawBsk < 68 || badShotRisk, bad = fitLv < 0 ? 2 : fitLv === 0 ? 1 : 0;
    const isSpCap = isSpin(bowl), shCap = m.ch.rawShot || m.ch.shot || "";
    const ptCap = m.pitch || "bal", swCap = m.ch.sw || "", vtCap = m.ch.vtype || del;
    let riskAdd = 0;
    if (pw0 === "hard") {
      if ((ptCap === "green" && !isSpCap) || ((ptCap === "dry" || ptCap === "slow") && isSpCap) || ptCap === "slow") riskAdd += 0.022;
      if (!isSpCap && (swCap === "out" || swCap === "in")) riskAdd += 0.020;
      if (del === "slow" || vtCap === "offc" || vtCap === "legc" || vtCap === "wobble" || del === "googly" || vtCap === "carrom" || del === "arm") riskAdd += 0.028;
      if (!isSpCap && shCap === "charge") riskAdd += 0.055;
      if (m.ch.ax != null && m.ch.ax >= 0.40) riskAdd += 0.028;
      if (inn.fld === "def" || inn.fld === "death") riskAdd += 0.018;
    }
    const baseHardCap = Math.min(0.21, (weak ? 0.17 : 0.105) + riskAdd);
    const cap = pw0 === "hard" ? [baseHardCap, Math.min(0.24, 0.18 + riskAdd * 0.5), 0.32][bad] : pw0 === "neu" ? [weak ? .09 : .052, .11, .19][bad] : pw0 === "rot" ? [weak ? .05 : .026, .06, .12][bad] : 1;
    let t = 0; for (const k in p) t += p[k];
    if (cap < 1 && t > 0 && p.w / t > cap) p.w = cap * (t - p.w) / (1 - cap);
  }
  if (m.tac && !m.od && !m.fc && !m.nets) { /* v573 bat-ball balance (Pro Tactics only - Classic already scores like the IPL): calibrated to real IPL / short-format scoring by phase */
    const short = m.ov <= 10, tb = TB(m, inn), ph = inn.so ? 2 : inn.B >= tb * (short ? .7 : .8) ? 2 : inn.B < tb * (short ? .3 : .3) ? 0 : 1;
    const K = (short ? BAL573[10] : BAL573[20])[ph];
    p[4] *= K[0]; p[6] *= K[1]; p.w *= K[2]; p.d *= K[3];
    if (m.ch && m.ch._h600 && intent !== "def") { /* v600: a person sees where the ball lands and picks a matching shot every time, which the computer does not: on Normal that made 13-15 an over against the computer's 9-10 */
      const H = HUM600[m.lvl] || HUM600.normal, big = m.ch.pwr === "hard" ? 1 : .7; /* the big swing carries the full correction, a ground shot about half */
      const T6 = TIME602[m.ch.tm]; if (T6) { p[4] *= T6[0]; p[6] *= T6[1]; p.w *= T6[2]; p.d *= T6[3]; }
      p[4] *= 1 - (1 - H[0]) * big; p[6] *= H[1]; p.w *= 1 + (H[2] - 1) * big; p.d *= 1 + (H[3] - 1) * big;
    }
  }
  if (m.od && !m.fc) { p[4] *= OD_K[0]; p[6] *= OD_K[1]; p.d *= OD_K[2]; p.w *= OD_K[3]; } /* v317 one-day: 50 overs to build an innings */
  if (m.fc) { p[4] *= FC_K[0]; p[6] *= FC_K[1]; p[1] *= FC_K[2]; p[2] *= FC_K[2]; p[3] *= FC_K[2]; p.d *= FC_K[3]; } /* v317 first-class: patient cricket — fewer boundaries, more dots */
  return p;
}

/* v602 batting timing: fours, sixes, wickets, dots. "good" and "not timed" change nothing */
const TIME602 = { p: [1.22, 1.28, .70, .84], e: [.74, .62, 1.28, 1.14], l: [.74, .62, 1.28, 1.14] };

/* ---------- rain and the DLS target (v602) ----------
   Under cloud it can rain once while the second side is chasing. Overs are lost and the target is worked out again from the
   published Duckworth-Lewis Standard Edition table: how much of their overs-and-wickets "resources" the chasing side lost. */
const DL602 = [[1, 3.6, 3.6, 3.5, 3.4, 2.5], [5, 17.2, 16.8, 15.4, 12.5, 4.6], [10, 32.1, 30.8, 26.1, 17.9, 4.7], [20, 56.6, 52.4, 38.6, 21.2, 4.7], [25, 66.5, 60.5, 42.2, 21.6, 4.7], [30, 75.1, 67.3, 44.7, 21.8, 4.7], [40, 89.3, 77.8, 47.6, 22, 4.7], [50, 100, 85.1, 49, 22, 4.7]], DLW = [0, 2, 5, 7, 9];
function dlRes(ov, w) {
  if (ov <= 0 || w >= 10) return 0; w = clamp(w, 0, 9); let c = 0; while (c < 3 && DLW[c + 1] < w) c++; const f = (w - DLW[c]) / (DLW[c + 1] - DLW[c]), at = q => q[c + 1] + (q[c + 2] - q[c + 1]) * f;
  let a = [0, 0, 0, 0, 0, 0]; for (const b of DL602) { if (ov <= b[0]) return at(a) + (at(b) - at(a)) * (ov - a[0]) / (b[0] - a[0]); a = b; } return at(a);
}
function rainStop(m, inn) {
  if (m.cur !== 1 || m.rain || m.fc || m.od || m.nets || m.so || m.fast || m.isShowcase || m.cr || !(m.ov >= 5) || !m.tgt || !m.aiT || (m.aiT[m.a] && m.aiT[m.b]) || /final/i.test(m.label || "")) return;
  if (m._rr == null) m._rr = process.env.RAIN_TEST || (m.cloud && rnd() < .35) ? Math.max(1, Math.round(m.ov * (.25 + rnd() * .3))) : 0;
  const done = Math.floor(inn.B / 6), left = m.ov - done; if (!m._rr || done !== m._rr) return;
  const lost = Math.min(left - 2, m.ov <= 6 ? 1 : m.ov <= 12 ? 2 : 3 + Math.floor(rnd() * 3)); if (lost < 1) return;
  const S = m.tgt - 1, R1 = dlRes(m.ov, 0), R2 = R1 - (dlRes(left, inn.W) - dlRes(left - lost, inn.W)), tgt = Math.floor(S * R2 / R1) + 1;
  if (tgt - inn.R < 6) return; /* the chase is nearly done: the shower stays away */
  m.rain = { at: inn.B, lost, ov0: m.ov, tgt0: m.tgt, ov: m.ov - lost, tgt }; m.ov -= lost; m.tgt = tgt;
  say(m, `🌧️ Rain stops play! ${lost} over${lost === 1 ? " is" : "s are"} lost. New target by DLS: ${tgt} in ${m.ov} overs. ${inn.bat} need ${tgt - inn.R} from ${m.ov * 6 - inn.B} balls.`, "info");
}

/* ---------- match lifecycle ---------- */
function newInnings(bat, bowl, xiBat, xiBowl) {
  const bt = {}; xiBat.slice(0, 2).forEach((i, k) => bt[i] = { r: 0, b: 0, f: 0, s: 0, out: "", pos: k + 1 });
  return { bat, bowl, xi: xiBat, bx: xiBowl, R: 0, W: 0, B: 0, ex: 0, bt, bw: {}, st: xiBat[0], ns: xiBat.length > 1 ? xiBat[1] : null, yet: xiBat.slice(2), bow: null, prev: null, fld: "bal", spots: presetSpots("bal", 0), ov: [], fow: [], dh: {}, wp: false, wm: [] };
}
/* HOME GROUNDS: league games are played at the first team's home ground, knockouts and the final in Ahmedabad.
   Each ground has its own size and pitch character (and how often dew comes), like the real venues. */
const VENUES = {
  MI: { n: "Wankhede Stadium", c: "Mumbai", soil: "red", r: 66, p: { red: 38, flat: 30, green: 16, bal: 16 }, dew: .6, six: 1.06 },
  CSK: { n: "MA Chidambaram Stadium", c: "Chennai", soil: "black", r: 74, p: { dry: 44, slow: 26, bal: 20, flat: 10 }, dew: .3, six: .94 },
  RCB: { n: "M. Chinnaswamy Stadium", c: "Bengaluru", soil: "red", r: 62, p: { flat: 48, red: 26, bal: 16, green: 10 }, dew: .45, six: 1.12 },
  KKR: { n: "Eden Gardens", c: "Kolkata", r: 72, p: { bal: 34, flat: 26, slow: 16, dry: 14, green: 10 }, dew: .55, six: .98 },
  DC: { n: "Arun Jaitley Stadium", c: "Delhi", r: 65, p: { flat: 34, slow: 28, dry: 22, bal: 16 }, dew: .4, six: 1.05 },
  SRH: { n: "Rajiv Gandhi Intl. Stadium", c: "Hyderabad", r: 70, p: { flat: 48, red: 22, bal: 20, dry: 10 }, dew: .35, six: 1.02 },
  RR: { n: "Sawai Mansingh Stadium", c: "Jaipur", soil: "alluvial", r: 76, p: { bal: 32, dry: 24, slow: 20, flat: 16, green: 8 }, dew: .35, six: .92 },
  PBKS: { n: "Maharaja Yadavindra Singh Stadium", c: "Mullanpur", soil: "alluvial", r: 72, p: { green: 38, red: 22, bal: 24, flat: 16 }, dew: .45, six: .98 },
  LSG: { n: "Ekana Stadium", c: "Lucknow", soil: "black", r: 74, p: { slow: 38, dry: 30, bal: 18, red: 14 }, dew: .4, six: .94 },
  GT: { n: "Narendra Modi Stadium", c: "Ahmedabad", soil: "mixed", r: 76, p: { bal: 28, red: 24, slow: 20, flat: 16, green: 12 }, dew: .4, six: .96 },
};
/* v405: knockouts (quarter-finals, qualifiers, eliminator, semis, final) are in Ahmedabad - unless Gujarat Titans play in it:
   then it moves to a neutral ground that belongs to neither side, so nobody gets home advantage in a knockout. */
const NEUTRAL = ["KKR", "MI", "DC", "CSK", "RCB", "SRH", "RR", "PBKS", "LSG"];
const isKO = label => /Final|Qualifier|Eliminator|Semi|Quarter/i.test(label || "");
const venueFor = (a, label, b) => { let k; if (isKO(label)) k = (a === "GT" || b === "GT") ? (NEUTRAL.find(x => x !== a && x !== b) || "KKR") : "GT"; else k = VENUES[a] ? a : "GT"; return { k, ...VENUES[k] }; };
/* v405: HOME TEAM CHOOSES THE PITCH (league games only, before the toss): one of the three surfaces its ground can produce. */
const pitchOpts = m => { const v = m && m.venue && VENUES[m.venue.k]; if (!v) return []; const o = Object.keys(v.p).sort((x, y) => v.p[y] - v.p[x]).slice(0, 3); return o.includes("bal") ? o : o.concat("bal"); }; /* v607: a sporting pitch (fair for bat and ball) can always be chosen */
function setPitch(m, p) {
  m.pitch = p; m.cloud = p !== "flat" && m.cloud;
  if (Array.isArray(m.com) && m.venue) {
    const c0 = m.com.find(c => c && (String(c.t || "").includes("Pitch report:") || String(c.t || "").includes("inspecting the surface")));
    if (c0) c0.t = `🏟️ ${m.venue.n}, ${m.venue.c}. Pitch report: ${PITCH[p]}.${m.dew ? " 💧 Dew expected later — spinners will find it hard in the second innings." : ""}${m.cloud ? " ☁️ Overcast skies — the new ball will swing more, and for longer." : ""}`;
  }
}
function choosePitch(m, team, p) {
  if (!m || !m.pc || m.pc.done || m.ph !== "toss" || team !== m.pc.by || !m.pc.opts.includes(p)) return false;
  setPitch(m, p); m.pc.done = 1; m.pc.p = p; m.n = (m.n || 0) + 1; m.dl = Date.now() + 12000; say(m, `🏠 ${team} chose a ${String(p)} pitch at home.`, "info"); return true;
}
function aiChoosePitch(m) { /* the computer picks the surface that suits its own eleven: spinners -> dry/slow, seamers -> green/red, big hitters -> flat */
  if (!m || !m.pc || m.pc.done) return;
  const xi = (m.xi && m.xi[m.pc.by]) || [], spin = xi.filter(i => isSpin(i)).length, pace = xi.filter(i => !isSpin(i) && (P[i][1] === "BOWL" || P[i][1] === "AR")).length;
  const want = spin >= 3 ? ["dry", "slow"] : pace >= 4 ? ["green", "red"] : ["flat", "bal"];
  const p = m.pc.opts.find(x => want.includes(x)) || m.pc.opts[0]; if (p) choosePitch(m, m.pc.by, p);
}
function refreshVenue(m, v) {
  if (!m || !v) return;
  const full = VENUES[v.k] ? { k: v.k, ...VENUES[v.k] } : v;
  const pitch = full.p ? pickW(full.p) : (m.pitch || "bal"), dew = full.dew != null ? (rnd() < full.dew) : m.dew, cloud = pitch !== "flat" && rnd() < .22;
  m.pitch = pitch; m.dew = dew; m.cloud = cloud;
  m.venue = { k: full.k, n: full.n, c: full.c, r: full.r, six: full.six, soil: full.soil || "alluvial" };
  if (m.com && m.com[0] && String(m.com[0].t || "").includes("Pitch report:")) {
    m.com[0].t = `🏟️ ${full.n}, ${full.c}. Pitch report: ${PITCH[pitch]}.${dew ? " 💧 Dew expected later — spinners will find it hard in the second innings." : ""}${cloud ? " ☁️ Overcast skies — the new ball will swing more, and for longer." : ""}`;
  }
}
function createMatch(id, a, b, ov, bs, xiA, xiB, now, label, sqA, sqB, fast, skill, pref) {
  const bench = { [a]: (sqA || []).filter(i => !xiA.includes(i)), [b]: (sqB || []).filter(i => !xiB.includes(i)) };
  if (pref) for (const k of [a, b]) if (bench[k].includes(pref[k])) bench[k] = [pref[k], ...bench[k].filter(x => x !== pref[k])]; // the manager's chosen Impact Player is offered first
  const venue = venueFor(a, label, b), pitch = pickW(venue.p), dew = rnd() < venue.dew, cloud = pitch !== "flat" && rnd() < .22;
  return { id, a, b, ov, bs, label: label || "", xi: { [a]: xiA.slice(), [b]: xiB.slice() }, bench, imp: {}, so: 0, fast: !!fast, sk: skill ? 1 : 0, ph: "toss", need: "call", dl: now + 12000, ch: {}, toss: {}, inn: [], cur: 0, com: [{ t: `🏟️ ${venue.n}, ${venue.c}. Pitch report: ${PITCH[pitch]}.${dew ? " 💧 Dew expected later — spinners will find it hard in the second innings." : ""}${cloud ? " ☁️ Overcast skies — the new ball will swing more, and for longer." : ""}`, k: "info" }], last: null, res: null, n: 0, pitch, dew, cloud, venue: { k: venue.k, n: venue.n, c: venue.c, r: venue.r, six: venue.six, soil: venue.soil || "alluvial" } };
}
const quota = m => m.nets || m.fc ? 99 : m.cur >= 2 ? 1 : Math.max(1, Math.ceil((m.rain ? m.rain.ov0 : m.ov) / 5)); /* nets: bowl as many overs as you like */
const chase = m => m.fc ? m.cur === 3 : m.cur % 2 === 1;
const canImpact = (m, team) => !m.nets && !m.fc && m.cur < 2 && !m.imp[team] && (m.bench[team] || []).length > 0;
const osOK = (m, team) => i => !isOS(i) || m.xi[team].filter(isOS).length < 4; // IPL: an overseas Impact Player only if the XI has fewer than 4 overseas (with 4, the sub must be Indian)
const subsOf = (m, team) => (m.subs && m.subs[team] && m.subs[team].length) ? m.bench[team].filter(i => m.subs[team].includes(i)) : m.bench[team]; /* IPL: the Impact Player must be one of the 5 substitutes named after the toss */
const impBowlers = (m, team) => canImpact(m, team) ? subsOf(m, team).filter(isBowler).filter(osOK(m, team)) : [];
const impBatters = (m, team) => canImpact(m, team) ? subsOf(m, team).filter(osOK(m, team)) : [];
function impactSwap(m, team, inId, pool, val, want) {
  if (m.cr && team === m.cr.team) { pool = pool.filter(i => i !== m.cr.i); if (!pool.length) return null; } /* v310: your career player is never subbed off */
  if (isOS(inId) && m.xi[team].filter(isOS).length >= 4) return null; // v458 real IPL rule: if starting XI has 4 overseas, Impact Sub MUST be Indian
  if (!pool.length) return null;
  const out = want != null && pool.includes(want) ? want : pool.slice().sort((x, y) => val(x) - val(y))[0]; // the manager chooses who goes out; auto-pick the weakest if none chosen
  if (out == null) return null;
  m.xi[team] = m.xi[team].map(x => x === out ? inId : x);
  m.bench[team] = m.bench[team].filter(x => x !== inId);
  m.imp[team] = { in: inId, out };
  say(m, `⚡ Impact Player! ${nm(inId)} comes in for ${nm(out)} (${team}).`, "imp");
  return out;
}
const partTimerScore = (inn, i) => ((inn && inn.bw && inn.bw[i] && inn.bw[i].b > 0) ? 100 : 0) + (SPINK[nm(i)] ? 18 : 0) + bowlSkill(i);
function eligible(m, inn) {
  const q = quota(m), cnt = i => (inn.bw[i] ? Math.floor(inn.bw[i].b / 6) : 0);
  const N = TB(m, inn) / 6, o = Math.floor(inn.B / 6), left = N - o;
  const realAll = inn.bx.filter(i => isBowler(i) && cnt(i) < q && (!m.fc || fcFresh(inn, i, o)));
  const cap = realAll.reduce((t, i) => t + Math.max(0, q - cnt(i)), 0);
  const realNow = realAll.filter(i => i !== inn.prev);
  let e = realNow.slice();
  // Only add the single best non-keeper part-timer if real bowlers cannot cover the remaining overs (and we are in middle overs or out of real bowlers)
  const pp = o < Math.ceil(N * .3), death = o >= Math.ceil(N * .8);
  if (!e.length || (cap < left && !pp && !death)) {
    const allPT = inn.bx.filter(i => !isBowler(i) && P[i][1] !== "WK" && cnt(i) < q)
      .sort((a, b) => partTimerScore(inn, b) - partTimerScore(inn, a));
    const primaryPT = allPT[0];
    if (primaryPT != null && primaryPT !== inn.prev) {
      e.push(primaryPT);
    } else if (!e.length) {
      const fallbackPT = allPT.find(i => i !== inn.prev);
      if (fallbackPT != null) e.push(fallbackPT);
    }
  }
  if (!e.length) e = inn.bx.filter(i => P[i][1] !== "WK" && i !== inn.prev && cnt(i) < q);
  if (!e.length) e = inn.bx.filter(i => i !== inn.prev && cnt(i) < q);
  if (!e.length) e = inn.bx.filter(i => i !== inn.prev);
  if (!e.length) e = inn.bx.slice();
  return e;
}
const cur = m => m.inn[m.cur];
function sideFor(m) {
  const inn = cur(m);
  if (m.need === "call") return m.a;
  if (m.need === "dec") return m.toss.win;
  if (m.need === "bowler") return inn.bowl;
  if (m.need === "bat" || m.need === "open" || m.need === "hit") return inn.bat;
  if (m.need === "bowl") return inn.bowl;
  return null;
}
function say(m, txt, kind) { m.com.unshift({ t: txt, k: kind || "" }); if (m.com.length > 40) m.com.length = 40; }

/* CPU decisions (also used when a human's timer runs out) */
function aiSide(m, inn) { // computer batter: hit towards the open side, with the line
  if (!inn.spots) return "any"; const k = spotStats(inn.spots), ln = m.ch.line;
  const off = (k.offD ? -2 : 1) * 1 - k.offI * .4 + (ln === "off" ? 1 : 0), leg = (k.legD ? -2 : 1) - k.legI * .4 + (ln === "leg" ? 1 : 0);
  return Math.abs(off - leg) < .8 ? "any" : off > leg ? "off" : "leg";
}
/* the evolving brain: this team's own variation of the learned numbers (all 1 when there is none) */
const BR1 = {};
/* in-tournament form: a team on a losing run turns more aggressive; a team on a winning run stays the course */
const FORM = (m, team) => (m && m.tfm && m.tfm[team]) || null;
const BT = (m, team) => (m && m.bth && m.bth[team]) || BR1, bt1 = (B, k) => (B[k] == null ? 1 : B[k]);
/* ---------- learned batting intent: the AI works out its own plan ----------
   Nobody tells it what is good. From the balls it plays (with some random experiments, so the result is not biased by our own
   rules) it learns what each batting approach really produces: the chance of 0, 1, 2, 3, 4, 6 or a wicket, for each stage of the
   innings, batter quality and bowler quality. Then it plans ahead over the whole innings (dynamic programming): the
   value of every situation = best expected score when batting first, best chance of winning when chasing, and each ball it picks
   the approach with the best long-term value. Used only where the team's switch "v3" is on. */
let IXON = [true, false, false]; const IXST = { w: [0, 0, 0], n: [0, 0, 0] }; // IXON: which formats the learned batting is used in (decided by the nightly test against the rules); IXST: that test's running score
const OM = {}, OMC = {}, CH = {}, SKW = {}; let OMN = 0; // SKW: the typical batter quality at the crease after w wickets have fallen (the tail is weaker)
const skAt = (ob, wl) => { const e = SKW[ob + "|" + (10 - wl)]; return e && e[0] >= 20 ? Math.max(0, Math.min(3, Math.round(e[1] / e[0]))) : 2; }; const OMF = [0, 0, 0]; // OM: fine table, OMC: coarse (format+stage+approach), CH: what it chose (display only)
const ROV = [0, 1, 2, 3, 4, 6], ro = r => r <= 0 ? 0 : r >= 5 ? 5 : r;
const ixB = (m, inn) => { const balls = TB(m, inn), left = balls - inn.B; return { ob: m.ov <= 6 ? 0 : m.ov <= 12 ? 1 : 2, ph: left / balls >= .67 ? 0 : left / balls >= .33 ? 1 : 2, left, balls, wl: Math.max(0, Math.min(10, inn.xi.length - 1 - inn.W)), sk: (k => k < 55 ? 0 : k < 70 ? 1 : k < 82 ? 2 : 3)(batSkill(inn.st)), bs: (k => k < 60 ? 0 : k < 75 ? 1 : 2)(bowlSkill(inn.bow)), se: ((inn.bt[inn.st] || {}).b || 0) >= 8 ? 1 : 0 }; };
function ixRec(m, inn, intent, r, w) { // every ball that was played by a random experiment (not look-ahead copies, not super overs)
  if (m.sim || m.so || inn.st == null || inn.bow == null || process.env.IX_FREEZE || !(m.ch && m.ch.ixr)) return;
  const b = ixB(m, inn), kf = `${b.ob}|${b.ph}|${b.sk}|${b.bs}|${b.se}|${intent}`, kc = `${b.ob}|${b.ph}|${intent}`, o = w ? 6 : ro(r);
  for (const [T, k] of [[OM, kf], [OMC, kc]]) { const e = T[k] = T[k] || [0, 0, 0, 0, 0, 0, 0, 0]; e[0]++; e[1 + o]++; }
  OMN++; OMF[b.ob]++;
}
function ixP(ob, ph, sk, bs, se, a) { // probabilities of [0,1,2,3,4,6,wicket] for this approach in this situation (fine data shrunk towards the coarse table); se: batter settled (1), new (0), or -1 = either
  const f = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const x of se < 0 ? [0, 1] : [se]) { const e = OM[`${ob}|${ph}|${sk}|${bs}|${x}|${a}`]; if (e) for (let i = 0; i < 8; i++) f[i] += e[i]; }
  const c = OMC[`${ob}|${ph}|${a}`] || [0, 0, 0, 0, 0, 0, 0, 0], K = 40, nc = Math.max(1, c[0]);
  const pr = []; for (let i = 0; i < 7; i++) pr.push((f[1 + i] + K * (c[1 + i] || 0) / nc) / (f[0] + K)); return pr;
}
const DPV = {}; // cached plans: `${kind}|${ob}|${balls}` -> { n, A }
function ixPlan(kind, ob, balls) {
  const key = `${kind}|${ob}|${balls}`, c = DPV[key]; if (c && OMN < c.n * 1.3 + 500) return c;
  const NM = Math.floor(balls * 2.6) + 12, W1 = 11;  // the plan assumes an average batter and bowler; each ball then uses the real ones
  const pp = (b, a, wl) => ixP(ob, b / balls >= .67 ? 0 : b / balls >= .33 ? 1 : 2, skAt(ob, wl), 1, -1, a);
  if (kind === "run") {
    const V = new Float64Array((balls + 1) * W1);
    for (let b = 1; b <= balls; b++) for (let wl = 1; wl < W1; wl++) { const ps = INTENTS.map(a => pp(b, a, wl)); { let best = -1e9; for (const p of ps) { let v = p[6] * V[(b - 1) * W1 + wl - 1]; for (let i = 0; i < 6; i++) v += p[i] * (ROV[i] + V[(b - 1) * W1 + wl]); if (v > best) best = v; } V[b * W1 + wl] = best; } }
    return DPV[key] = { n: OMN, A: V, NM };
  }
  const Wn = new Float32Array((balls + 1) * W1 * (NM + 1)); const ix = (b, wl, nd) => (b * W1 + wl) * (NM + 1) + nd;
  for (let b = 0; b <= balls; b++) for (let wl = 0; wl < W1; wl++) Wn[ix(b, wl, 0)] = 1;
  for (let b = 1; b <= balls; b++) for (let wl = 1; wl < W1; wl++) { const ps = INTENTS.map(a => pp(b, a, wl)); for (let nd = 1; nd <= NM; nd++) { let best = 0; for (const p of ps) { let v = p[6] * Wn[ix(b - 1, wl - 1, nd)]; for (let i = 0; i < 6; i++) v += p[i] * Wn[ix(b - 1, wl, Math.max(0, nd - ROV[i]))]; if (v > best) best = v; } Wn[ix(b, wl, nd)] = best; } }
  return DPV[key] = { n: OMN, A: Wn, NM };
}
function ixPick(m, inn, base) {
  const flag = (m.bth && m.bth[inn.bat] && m.bth[inn.bat].v3) || 0; if (!flag || inn.so || inn.fh || inn.st == null || inn.bow == null) return base;
  const b = ixB(m, inn); if (b.left < 1 || b.wl < 1) return base;
  if (!process.env.IX_FREEZE) { const e = SKW[b.ob + "|" + (10 - b.wl)] = SKW[b.ob + "|" + (10 - b.wl)] || [0, 0]; e[0]++; e[1] += b.sk; }
  if (!process.env.IX_FREEZE && flag === 2 && rnd() < .35) { const a = INTENTS[Math.floor(rnd() * 4)]; m.ch.ixr = 1; countCh(b, a); return a; } // a random experiment: its result is an unbiased lesson
  if (OMF[b.ob] < 3000) return base; // not enough experience in this format yet: use the rules
  const ch = chase(m), pl = ixPlan(ch ? "win" : "run", b.ob, b.balls), W1 = 11, NM = pl.NM;
  const need = ch ? m.tgt - inn.R : 0; if (ch && need <= 0) return base;
  const val = a => {
    const p = ixP(b.ob, b.ph, b.sk, b.bs, b.se, a); let v = 0;
    if (ch) { const g = (wl, nd) => pl.A[((b.left - 1) * W1 + wl) * (NM + 1) + Math.max(0, Math.min(NM, nd))]; v = p[6] * g(b.wl - 1, need); for (let i = 0; i < 6; i++) v += p[i] * g(b.wl, need - ROV[i]); }
    else { v = p[6] * pl.A[(b.left - 1) * W1 + b.wl - 1]; for (let i = 0; i < 6; i++) v += p[i] * (ROV[i] + pl.A[(b.left - 1) * W1 + b.wl]); }
    return v;
  };
  /* the rules are the starting point; the AI leaves them only where its own experience says another approach is clearly better,
     and the less experience it has for that situation, the bigger the proof it asks for. More matches = more freedom. */
  const vb = val(base); let best = base, bv = vb;
  for (const a of INTENTS) {
    if (a === base) continue;
    let n = 0; for (const x of [0, 1]) { const e = OM[`${b.ob}|${b.ph}|${b.sk}|${b.bs}|${x}|${a}`]; if (e) n += e[0]; }
    const va = val(a), margin = (ch ? .02 : .35) * (1 + 30 / Math.sqrt(n + 1));
    if (va - vb > margin && va > bv) { best = a; bv = va; }
  }
  countCh(b, best); return best;
}
function countCh(b, a) { if (process.env.IX_FREEZE) return; const kk = `${b.ob}|${b.ph}|${a}`; CH[kk] = (CH[kk] || 0) + 1; }
const STYT = (m, t) => (m && m.bth && m.bth[t] && m.bth[t].sty) || null; /* test opponents: "rnd" picks anything, "atk" always attacks, "dfn" always defends */
/* hitting power: batters below this cannot clear the rope (the wheel shows 4s instead of 6s for them) */
const canSix = id => !!ATT(id); // every batter may go for a big one; for tail-enders the engine makes it rare and risky (rating floors in ballProbs)
/* aim error (degrees, 1 sd) for a wheel shot: tight realistic dispersion so the ball goes where the user aimed */
function aimSd(m, inn, bat, bowl, pwr, del) {
  const rt = batSkill(bat) || 70, A = ATT(bat);
  let sd = Math.max(2.4, Math.min(8, 2.4 + (96 - rt) * .2 + Math.max(0, 55 - A.rt) * .04)); // nobody threads the needle every ball: even the best spray a few degrees
  if (pwr === "hard") sd *= 1.5; else if (pwr === "rot") sd *= .7;
  if (del === "york" || del === "bounce" || del === "slow") sd *= 1.3;
  if (bowlSkill(bowl) > 86) sd *= 1.15;
  const B = inn.bt[bat], SH = m.ov <= 10; if (B) sd *= B.b >= (SH ? 6 : 10) ? .82 : B.b < (SH ? 3 : 4) ? 1.1 : 1;
  return sd;
}
function aiIntent(m, inn) { if (m.fc) return fcIntent(m, inn); const sty = STYT(m, inn.bat); if (sty === "rnd") return INTENTS[Math.floor(rnd() * 4)]; if (sty === "atk") return rnd() < .5 ? "agg" : "hard"; if (sty === "dfn") return rnd() < .6 ? "def" : "neu";
  if (sty === "hAtk" || sty === "hCau" || sty === "hGam") { /* test opponents that bat like different kinds of people */
    const N = TB(m, inn) / 6, o = Math.floor(inn.B / 6), pp = o < Math.ceil(N * .3), dth = o >= Math.ceil(N * .8), rrr = chase(m) ? (m.tgt - inn.R) / Math.max(1, TB(m, inn) - inn.B) * 6 : 0;
    if (sty === "hAtk") return pp || dth ? (rnd() < .5 ? "hard" : "agg") : rnd() < .7 ? "neu" : "agg";
    if (sty === "hCau") return rrr > 10 ? "agg" : dth ? "agg" : rnd() < .45 ? "def" : "neu";
    return rrr > 8 || inn.W >= 4 ? (rnd() < .6 ? "hard" : "agg") : rnd() < .5 ? "agg" : "neu";
  }
  const acW = _alphaCrWeightFor(m, inn.bat);
  const acBatExplicit = !!(m.alphaCr && m.alphaCr[inn.bat]);
  const acBatReady = acBatExplicit || (process.env.ALPHACR_BAT_ON !== "0" && acW && ((acW.games || 0) >= 900 || process.env.ALPHACR_BAT_EARLY === "1"));
  if (acW && acBatReady) {
    try {
      const acOpts = m.acOpts && m.acOpts[inn.bat] ? m.acOpts[inn.bat] : (m.acFast ? { temp: 0.004 } : null);
      const r = AlphaCr.pickIntent(_acApi, m, inn, acW, acOpts);
      if (r && r.pick) {
        let pickI = r.pick;
        // v525: prevent short-format (5/10 ov) defensive crawl unless tail-enders or deep collapse
        if (!acBatExplicit && m.ov <= 10 && pickI === "def" && inn.W < 7 && batSkill(inn.st) >= 55 && rnd() < 0.78) {
          pickI = inn.B >= TB(m, inn) * .8 ? "agg" : "neu";
        }
        if (m._acTrace) m._acTrace.push({ t: "bat", tree:r.tree, x: r.x, probs: r.probs, pick: pickI, team: inn.bat });
        return pickI;
      }
    } catch (e) {}
  }
  const cfrOv = m.cfrBat && m.cfrBat[inn.bat];
  if (cfrOv || (BAT_AI_ON && (CFR_Q.games || 0) >= 20 && !(m.standIn && m.standIn[inn.bat]))) {
    const cp = cfrBatPick(m, inn, { q: cfrOv || CFR_Q, sharp: !!(cfrOv && m.cfrSharp) });
    if (cp) return cp;
  }
  const bBatOv = m.banditBat && m.banditBat[inn.bat];
  const banditBatAct = !!bBatOv || (BANDIT_ON && (BANDIT_Q.games || 0) >= 20 && !(m.standIn && m.standIn[inn.bat]));
  if (banditBatAct) {
    const bp = banditBatPick(m, inn, { q: bBatOv || BANDIT_Q, greedy: !!(bBatOv && m.banditGreedy) });
    if (bp) return bp;
  }
  const wpOverride = m.wpBat && m.wpBat[inn.bat];
  const wpActive = !!wpOverride || (WP_BAT_ON && !!WP_W && !(m.standIn && m.standIn[inn.bat]));
  if (wpActive) {
    const wpPick = wpBatPick(m, inn, { wt: wpOverride || WP_W, greedy: !!(wpOverride && m.wpGreedy) });
    if (wpPick) return wpPick;
  }
  const base = aiIntentRules(m, inn); const ix = ixPick(m, inn, base); const curPick = nbBatPick(m, inn, ix);
  if (WP_W && !m.nets && !m.fc && !inn.so && inn.st != null && inn.bow != null && !wpActive) {
    try { wpShadowLog(m, inn, curPick); } catch (e) {}
  }
  return curPick; }
const ixDump = () => ({ om: OM, omc: OMC, ch: CH, skw: SKW, on: IXON, st: IXST }), ixLoad = o => { if (o && o.om) { for (const k in OM) delete OM[k]; for (const k in OMC) delete OMC[k]; for (const k in CH) delete CH[k]; Object.assign(OM, o.om); Object.assign(OMC, o.omc || {}); Object.assign(CH, o.ch || {}); for (const k in SKW) delete SKW[k]; Object.assign(SKW, o.skw || {}); if (Array.isArray(o.on) && o.on.length === 3) IXON = o.on.map(Boolean); if (o.st && Array.isArray(o.st.w)) { IXST.w = o.st.w.slice(0, 3); IXST.n = o.st.n.slice(0, 3); } OMN = 0; OMF[0] = OMF[1] = OMF[2] = 0; for (const k in OMC) { OMN += OMC[k][0]; OMF[+k[0]] += OMC[k][0]; } for (const k in DPV) delete DPV[k]; } };
/* read-only summary for the Smart AI brain page: what the AI chose by itself, per format and stage, and what a wicket is worth to it */
/* nightly: add today's learned-vs-rules result for a format (older results fade a little), then decide whether the format is on */
function ixScore(ob, w, n) {
  IXST.w[ob] = IXST.w[ob] * .9 + w; IXST.n[ob] = IXST.n[ob] * .9 + n;
  const N = IXST.n[ob]; if (N < 60) return IXON[ob];
  const wr = IXST.w[ob] / N, se = Math.sqrt(Math.max(.01, wr * (1 - wr)) / N);
  if (wr - 1.28 * se > .5) IXON[ob] = true; else if (wr + 1.28 * se < .5) IXON[ob] = false; // clearly better: on. clearly worse: off. In between: leave as is
  return IXON[ob];
}
function ixInfo() {
  const fm = ["5-over", "10-over", "20-over"], ph = ["start", "middle", "end"], rows = [], BL = [30, 60, 120];
  for (let ob = 0; ob < 3; ob++) for (let p = 0; p < 3; p++) {
    const c = INTENTS.map(a => CH[`${ob}|${p}|${a}`] || 0), t = c.reduce((a, x) => a + x, 0); if (t < 20) continue;
    let w = 0; try { const pl = ixPlan("run", ob, BL[ob]), bb = Math.round(BL[ob] * [.83, .5, .17][p]); w = Math.max(0, pl.A[bb * 11 + 6] - pl.A[bb * 11 + 5]); } catch (e) {}
    rows.push({ f: fm[ob], p: ph[p], d: Math.round(100 * c[0] / t), n: Math.round(100 * c[1] / t), a: Math.round(100 * c[2] / t), h: Math.round(100 * c[3] / t), w: +w.toFixed(1) });
  }
  return { n: OMN, rows, on: IXON, st: [0, 1, 2].map(i => ({ wr: IXST.n[i] ? +(IXST.w[i] / IXST.n[i]).toFixed(3) : null, n: Math.round(IXST.n[i]) })) };
}
function aiIntentRules(m, inn) {
  const i = inn.st, balls = TB(m, inn), left = balls - inn.B, wl = inn.xi.length - 1 - inn.W, sk = batSkill(i);
  let w, must = false;
  if (chase(m)) {
    const need = m.tgt - inn.R, rpb = need / Math.max(1, left), rrr = rpb * 6;
    // what each approach roughly scores an over: defend ~3.5, neutral ~7, aggressive ~10, hard-hit ~11 (with far more risk)
    const spare = wl - Math.max(1, left / 12); // wickets beyond what the remaining balls need: spare ones are there to be spent
    if (left <= 18) { // the last three overs: think ball by ball
      w = rpb > 1.6 ? { agg: 30, hard: 70 } : rpb > 1.25 ? { neu: 5, agg: 50, hard: 45 } : rpb > 1.05 ? { neu: 20, agg: 60, hard: 20 } : rpb > .8 ? { neu: 50, agg: 45, hard: 5 } : { def: 15, neu: 75, agg: 10 };
      if (spare >= 3 && rpb > .9) { w.hard = (w.hard || 0) + 25; w.agg = (w.agg || 0) + 10; } // plenty of wickets in hand: go for it
      if (need <= 6 && left >= need) w = { def: 10, neu: 85, agg: 5 }; // just knock it around, no risks
      must = rpb > 1.05;
    } else {
      w = rrr > 11 ? { agg: 40, hard: 60 } : rrr > 9 ? { neu: 10, agg: 60, hard: 30 } : rrr > 7.2 ? { neu: 35, agg: 55, hard: 10 } : rrr > 6 ? { neu: 65, agg: 30, hard: 5 } : { def: 15, neu: 75, agg: 10 };
      if (spare >= 4 && rrr > 7) { w.hard = (w.hard || 0) + 15; w.neu = (w.neu || 0) * .6; } // wickets in hand, falling behind: accelerate
      if (spare < 0 && rrr < 11) { w.neu = (w.neu || 0) + 25; w.hard = (w.hard || 0) * .4; } // running out of batters: build
      if (m.ov >= 10 && left > 30) { // a long chase is paced, not slogged from ball one: keep wickets for the last five overs, and steady the ship when they tumble
        const rq = left > 48 && m.ov >= 20 ? Math.min(rrr, 9.4) : rrr; /* v406: only in 20-over chases (in a 10-over game it throttled the powerplay) */ // before the last eight overs nobody can score at 12 an over for long: bat at a strong but sustainable rate and keep wickets for the finish
        w = rq > 12 ? { neu: 10, agg: 45, hard: 45 } : rq > 10 ? { neu: 20, agg: 52, hard: 28 } : rq > 9 ? { neu: 38, agg: 46, hard: 16 } : rq > 8.2 ? { neu: 50, agg: 40, hard: 10 } : rq > 7.2 ? { neu: 60, agg: 34, hard: 6 } : rq > 6 ? { neu: 72, agg: 25, hard: 3 } : { def: 12, neu: 78, agg: 10 };
        const over = inn.W - (m.ov >= 20 ? 6.2 : 7.2) * Math.pow(inn.B / balls, 1.15);
        if (over > 2.5) { w.hard = (w.hard || 0) * .15; w.agg = (w.agg || 0) * .5; w.neu = (w.neu || 0) + 45; w.def = (w.def || 0) + 15; }
        else if (over > 1.2) { w.hard = (w.hard || 0) * .35; w.agg = (w.agg || 0) * .7; w.neu = (w.neu || 0) + 30; w.def = (w.def || 0) + 8; }
        else if (over < -1.2 && rrr > 7.5) { w.hard = (w.hard || 0) + 12; } // wickets in hand: can afford to go a little harder
        must = rrr > 12.5 && left <= 48;
      } else must = rrr > 9; /* v406: was overwriting the paced value, so every safety rule stayed off all innings */
    }
    if (!process.env.AI_WP_OFF && !m.so && !(m.ov >= 10 && left > 48)) { const P = wpGet(m, inn); if (P < .2) { w.hard = (w.hard || 0) * 1.25 + 5; w.def = 0; } else if (P > .8) { w.def = (w.def || 0) + 8; w.hard = (w.hard || 0) * .6; } } /* behind in the odds: take risks; far ahead: stay safe */
  } else {
    const pp = inn.B < balls * .3, death = inn.B >= balls * .8;
    w = death ? { neu: 15, agg: 40, hard: 45 } : pp ? { neu: 45, agg: 45, hard: 10 } : { neu: 55, agg: 35, hard: 10 };
    if (death && wl >= 6) w.hard = (w.hard || 0) + 20; // wickets in hand at the death: swing hard
    if (!death && wl <= 4) { w.def = (w.def || 0) + 15; w.hard = (w.hard || 0) * .5; } // collapse: rebuild
    if (m.ov <= 10 && wl >= 5) w = death ? { neu: 6, agg: 34, hard: 60 } : pp ? { neu: 22, agg: 48, hard: 30 } : { neu: 26, agg: 44, hard: 30 }; // 10 overs: wickets in hand are there to be spent
    if (m.ov >= 10 && !death) { // longer games: wickets are a resource. Losing them faster than par -> rebuild; well ahead of par and set -> cash in
      const parW = (m.ov >= 20 ? 6.2 : 7.2) * Math.pow(inn.B / balls, 1.15), ahead = parW - inn.W, set = inn.bt[i] && inn.bt[i].b >= 10;
      if (m.ov >= 20) {
        if (ahead < -2) w = { def: 22, neu: 62, agg: 15, hard: 1 };
        else if (ahead < -1) w = { def: 10, neu: 62, agg: 25, hard: 3 };
        else if (ahead > 1.2 && set && inn.B >= balls * .35) { w.hard = (w.hard || 0) + 18; w.agg = (w.agg || 0) + 8; }
      } else {
        // v525: 10-over sprint — steady briefly after collapse without crawling into a 40% def shell
        if (ahead < -2) w = { def: 4, neu: 46, agg: 38, hard: 12 };
        else if (ahead < -1) w = { def: 2, neu: 38, agg: 44, hard: 16 };
        else if (ahead > 1.2 && set && inn.B >= balls * .35) { w.hard = (w.hard || 0) + 18; w.agg = (w.agg || 0) + 8; }
      }
    }
  }
  { // strike farming: shield a tail-ender, or hand the strike to the set star
    const pn = inn.ns, ps = pn != null ? batSkill(pn) : 0, tail = sk < 50 && (ps >= 70 || ps - sk >= 22);
    if (tail && !must) { w.neu = (w.neu || 0) + 55; w.hard = (w.hard || 0) * .3; w.agg = (w.agg || 0) * .5; }
    else if ((inn.dots || 0) >= 3 && !must && rnd() < .5) w.neu = (w.neu || 0) + 18; // a quick one resets the pressure
    else if (!must && wl <= 4 && sk < 65) w.neu = (w.neu || 0) + 8;
    if (w.neu && chase(m) && left <= 12 && (m.tgt - inn.R) / Math.max(1, left) > 1.5) w.neu = 0; // no time to farm the strike
  }
  if (!must && (wl <= 2 || sk < 45)) { w.def = (w.def || 0) + 25; w.hard = (w.hard || 0) * .5; }
  if (must && sk < 60 && left > 6 && inn.ns != null && batSkill(inn.ns) >= 70) { w.neu = (w.neu || 0) + 60; w.hard = (w.hard || 0) * .4; w.agg = (w.agg || 0) * .6; } // even in a tight chase a tail-ender's job is to get the batter on strike
  if (!must && sk < 60 && left > 12 && m.ov >= 10) { w.agg = (w.agg || 0) * (m.ov >= 20 ? .3 : .6); w.hard = (w.hard || 0) * (m.ov >= 20 ? .12 : .35); w.neu = (w.neu || 0) + 30; w.def = (w.def || 0) + (m.ov >= 20 ? 14 : 4); } // a bowler with the bat in a long game: stay there, give the strike to the batter
  if (!must && (inn.fld === "def" || inn.fld === "death")) { w.neu = (w.neu || 0) + 20; w.hard = (w.hard || 0) * .8; }
  if (inn.bt[i] && inn.bt[i].b < 3 && (!must || TB(m, inn) - inn.B > 18)) { w.hard = (w.hard || 0) * (must ? .75 : .6); w.neu = (w.neu || 0) + 10; } /* v406: a new batter gets his eye in, even in a chase, unless it's the last 3 overs */
  if (inn.fh) return "hard"; // free hit: nothing to lose
  if ((inn.dots || 0) >= 3 && !m.sk) { w.agg = (w.agg || 0) + 12; w.hard = (w.hard || 0) + 6; } // dot balls pile up: he goes after one
  if (smartT(m, inn.bat) && !must) { const S = special(inn.bow); if (S && SPEC[nm(inn.bow)]) w.hard = (w.hard || 0) * .75; } // see off the star bowler
  if (FL(m, inn.bat, "fg")) {
    // Learned AI Batter Intelligence: attack weak/part-time bowlers, respect elite strike bowlers when wickets are needed, and cash in when set!
    const bSkNow = batSkill(i), wSkNow = bowlSkill(inn.bow);
    if (wSkNow <= 79 && bSkNow >= 78 && wl >= 4) { w.agg = (w.agg || 0) * 1.35 + 10; w.hard = (w.hard || 0) * 1.30 + 6; w.def = 0; }
    else if (wSkNow >= 90 && !must && wl <= 6) { w.hard = (w.hard || 0) * 0.55; w.neu = (w.neu || 0) * 1.25 + 12; }
  }
  { const Bn = BT(m, inn.bat); let g = bt1(Bn, "bat_agg"); { const f = FORM(m, inn.bat); if (f) g *= f.L >= 2 ? 1 + .05 * Math.min(f.L, 3) : f.W >= 3 ? .97 : 1; } if (g !== 1 && !must) { if (w.agg) w.agg *= g; if (w.hard) w.hard *= g; if (w.def) w.def /= g; } }
  if (inn.bow != null && !inn.so) {
    const rb = remBowlInfo(m, inn), ppNow = inn.B < balls * .3, ptNow = m.pitch || "bal";
    const noDew = !(m.dew && m.cur % 2 === 1);
    const spinTrack = ptNow === "dry" || ptNow === "slow" || rb.spinShare >= 0.45;
    if (ppNow && !isSpin(inn.bow) && noDew && spinTrack && wl >= 5) {
      w.agg = (w.agg || 0) * 1.20 + 8; w.hard = (w.hard || 0) * 1.25 + 8; w.neu = (w.neu || 0) * 0.72; w.def = 0;
    }
  }
  try { residualBatApply(m, inn, w); } catch (e) {}
  return pickW(w);
}
/* the computer remembers what each batter does to each kind of ball this match, and adapts */
const FAMN = { york: "yorkers", bounce: "short stuff", good: "good-length balls", slow: "slower balls", wide: "wide ones", stock: "stock balls", flight: "flighted balls", arm: "arm balls", googly: "googlies" };
function famOf(dv) {
  if (SK_SPIN.includes(dv.d)) return dv.d === "carrom" ? "stock" : dv.d;
  if (dv.d === "slow" || dv.d === "knuckle" || dv.d === "sbounce") return "slow";
  const z = lenZone(dv.y); if (dv.x > .6) return "wide";
  return z === "york" || z === "ft" ? "york" : z === "short" || z === "bouncer" ? "bounce" : "good";
}
/* matchups learned across every match played: bowler type vs batter type -> balls, runs, wickets (the brain keeps and saves it) */
let MU_NEW = {}, MU_ALL = {};
const muKey = (bowl, bat) => (isSpin(bowl) ? "S" + (turnsAway(bowl, bat) ? "a" : "i") : "P") + "|" + P[bat][1] + (STY(bat).lh ? "L" : "R");
let WP_NEW = {}, WP_ALL = {};
const muTake = () => { const o = MU_NEW; MU_NEW = {}; Object.assign(o, mindTake()); if (Object.keys(WP_NEW).length) o._wp = WP_NEW; WP_NEW = {}; if (Object.keys(PL_EVO_NEW).length) o._evo = PL_EVO_NEW; PL_EVO_NEW = {}; if (PERF_MU_DIRTY) { o._pm = PERF_MU.map(x => [+x.b.toFixed(4), +x.w.toFixed(4), x.nb, x.nw]); PERF_MU_DIRTY = false; } return o; }, muSet = t => { MU_ALL = {}; WP_ALL = {}; if (t && typeof t === "object") mindSet(t); if (t && typeof t === "object") for (const k of Object.keys(t)) { if (k === "_du" || k === "_wz" || k === "_pt" || k === "_pr") continue; if (k === "_wp") WP_ALL = t[k] || {}; else if (k === "_evo") { const ev = t[k] || {}; for (const pid in ev) PL_EVO[pid] = ev[pid]; } else if (k === "_pm") { const a = t[k]; if (Array.isArray(a)) a.slice(0, 4).forEach((x, q) => { if (Array.isArray(x) && x[2] >= PERF_MU[q].nb) PERF_MU[q] = { b: +x[0] || 0, w: +x[1] || 0, nb: x[2] | 0, nw: x[3] | 0 }; }); } else MU_ALL[k] = t[k]; } };
/* win-probability model: how often chasing teams actually won from each situation (overs left x wickets lost x required rate), learned from every simulated chase */
function wpKey(m, inn) { const balls = TB(m, inn), left = balls - inn.B, rrr = (m.tgt - inn.R) / Math.max(1, left) * 6; return Math.min(9, Math.floor(left / balls * 10)) + "|" + Math.min(9, inn.W) + "|" + Math.max(0, Math.min(15, Math.floor(rrr))); }
function wpGet(m, inn) {
  const balls = TB(m, inn), left = balls - inn.B, rrr = (m.tgt - inn.R) / Math.max(1, left) * 6, wl = inn.xi.length - 1 - inn.W;
  const z = (7.8 - rrr) * .5 * (m.ov <= 10 ? .8 : 1) + (wl - 5) * .3 - (rrr > 6 ? (10 - Math.min(10, left / 6)) * .02 * (rrr - 6) : 0), pr = 1 / (1 + Math.exp(-z)); /* rough formula used until real data exists */
  const e = WP_ALL[wpKey(m, inn)]; return e ? (e[0] + 25 * pr) / (e[1] + 25) : pr;
}
function wpRec(m, inn) { if (m.sim || m.so || !chase(m) || inn.B % 3) return; (m.wpk = m.wpk || new Set()).add(wpKey(m, inn)); }
function wpEnd(m, won) { if (!m.wpk) return; for (const k of m.wpk) { const e = WP_NEW[k] = WP_NEW[k] || [0, 0]; e[1]++; if (won) e[0]++; } m.wpk = null; }
function muEdge(bowl, bat) { // runs per ball better (positive) or worse than average for this bowler type against this kind of batter, once there is enough data
  const e = MU_ALL[muKey(bowl, bat)], tb = Object.values(MU_ALL).reduce((a, x) => a + x[0], 0), tr = Object.values(MU_ALL).reduce((a, x) => a + x[1], 0);
  if (!e || e[0] < 150 || tb < 1500) return 0; return Math.max(-.25, Math.min(.25, tr / tb - e[1] / e[0]));
}
function learn(m, bat, bowl, fam, r, w, ang) {
  if (!m.sim && P[bat] && P[bowl]) { const k = muKey(bowl, bat), e = MU_NEW[k] = MU_NEW[k] || [0, 0, 0]; e[0]++; e[1] += r; if (w) e[2]++; }
  const L = (m.lr = m.lr || {}), b = L[bat] = L[bat] || { f: {}, a: [], sp: [0, 0], pc: [0, 0] };
  const f = b.f[fam] = b.f[fam] || [0, 0, 0]; f[0]++; f[1] += r; if (w) f[2]++;
  const t = isSpin(bowl) ? b.sp : b.pc; t[0]++; t[1] += r;
  if (ang != null && r >= 1) { b.a.push([Math.round(ang), r]); if (b.a.length > 14) b.a.shift(); }
}
function adapt(m, inn, w) {
  const b = m.lr && m.lr[inn.st]; if (!b) return null;
  let tot = 0, bl = 0; for (const k in b.f) { tot += b.f[k][1]; bl += b.f[k][0]; }
  const avg = bl ? tot / bl : 1.2; let cut = null;
  for (const k in w) {
    const f = b.f[k]; if (!f || f[0] < 2) continue;
    const rpb = f[1] / f[0]; let x = rpb >= 2.2 ? .3 : rpb >= 1.6 ? .55 : rpb > avg * 1.3 ? .8 : rpb <= .6 ? 1.35 : 1;
    if (f[2]) x *= 1 + .35 * f[2]; // got him out with it before
    w[k] *= x; if (x <= .55 && (!cut || rpb > cut[1])) cut = [k, rpb];
  }
  return cut;
}
const tactical35=new WeakSet();
function aiDelivery(m, inn) {
  tactical35.delete(m);
  AlphaCr?.commit35?.(m,inn,null);
  const bowl = inn.bow, balls = TB(m, inn), death = inn.B >= balls * .8, pp = inn.B < balls * .3, h = inn.dh[bowl] || [];
  let w = isSpin(bowl) ? { stock: 42, flight: 22, arm: 18, googly: 18 } : death ? { york: 16, slow: 34, wide: 12, good: 22, bounce: 16 } : pp ? { good: 52, bounce: 20, york: 10, slow: 12, wide: 6 } : { good: 42, slow: 24, bounce: 19, york: 9, wide: 6 }; /* v298: fewer yorkers at the death, more slower balls, wide yorkers and bumpers like real IPL quicks */
  if (h.length >= 2 && h[h.length - 1] === h[h.length - 2]) delete w[h[h.length - 1]];
  { const Bn = BT(m, inn.bowl); if (w.york) w.york *= bt1(Bn, "bowl_york"); if (w.slow) w.slow *= bt1(Bn, "bowl_slow"); if (w.bounce) w.bounce *= bt1(Bn, "bowl_bounce"); }
  if (FE(m, inn.bowl, "rp") && !isSpin(bowl) && PROF.l[nm(bowl)]) { // his real record by length: lean on what has gone for fewer runs per ball
    const L = PROF.l[nm(bowl)], mp = { york: "york", bounce: "short", good: "good" }; let tw = 0, tr = 0; for (const x in L) { tw += L[x][0]; tr += L[x][0] * L[x][1]; }
    if (tw > .3) { const av = tr / tw; for (const k2 in mp) if (w[k2] && L[mp[k2]]) w[k2] *= Math.max(.7, Math.min(1.4, av / Math.max(.5, L[mp[k2]][1]))); }
  }
  if ((inn.bc || 0) >= 2) delete w.bounce;
  if (m.tac) { // the computer bowls only what is in his bag too
    const ars = arsenal(bowl);
    if (isSpin(bowl)) { if (!ars.includes("G")) delete w.googly; if (!ars.includes("A")) delete w.arm; }
    else { if (!ars.includes("Y")) delete w.york; if (!ars.includes("B")) delete w.bounce; if (!ars.includes("S")) delete w.slow; }
    if (!Object.keys(w).length) w = isSpin(bowl) ? { stock: 1 } : { good: 1 };
  }
  const acW = _alphaCrWeightFor(m, inn.bowl);
  if (acW) {
    try {
      const acOpts = Object.assign({ lookahead: !(m.acFast || m.fast) }, m.acOpts && m.acOpts[inn.bowl] ? m.acOpts[inn.bowl] : null);
      const r = AlphaCr.pickDelivery(_acApi, m, inn, acW, acOpts);
      if (r && r.pick) {
        AlphaCr.commit35?.(m,inn,r);
        if(r.tactic)tactical35.add(m);
        m.aiLine = r.line || "off";
        if (m._acTrace) m._acTrace.push({ t: "bowl", tree:r.tree, x: r.x, probs: r.probs, lineProbs: r.lineProbs, line: m.aiLine, dels: r.dels, pick: r.pick, team: inn.bowl });
        return r.pick;
      }
    } catch (e) {}
  }
  const bBowlOv = m.banditBowl && m.banditBowl[inn.bowl];
  if (bBowlOv || ((BOWL_AI_ON || BANDIT_ON) && (BANDIT_Q.games || 0) >= 20 && !(m.standIn && m.standIn[inn.bowl]))) {
    m.aiLine = "off";
    const bpD = banditBowlPick(m, inn, Object.keys(w), { q: bBowlOv || BANDIT_Q, greedy: !!(bBowlOv && m.banditGreedy) });
    if (bpD) return bpD;
  }
  // Target batter trait weaknesses and respect strengths
  if (inn.st != null) {
    const [ts, tw] = traits(inn.st);
    if (isSpin(bowl)) {
      if (tw === "spinW") { if (w.flight) w.flight *= 1.6; if (w.googly) w.googly *= 1.5; }
      if (ts === "spin") { if (w.flight) w.flight *= 0.65; if (w.arm) w.arm *= 1.35; }
    } else {
      if (tw === "shortW" && (inn.bc || 0) < 2) { if (w.bounce) w.bounce *= 2.2; }
      if (tw === "yorkW") { if (w.york) w.york *= 1.9; }
      if (tw === "slowW") { if (w.slow) w.slow *= 1.9; }
      if (tw === "wideW" && death) { if (w.wide) w.wide *= 1.8; }
      if (ts === "short") { if (w.bounce) w.bounce *= 0.45; }
      if (ts === "slow") { if (w.slow) w.slow *= 0.55; }
      if (ts === "york") { if (w.york) w.york *= 0.7; }
    }
  }
  if (smartT(m, inn.bowl)) {
    const last = h[h.length - 1];
    const last2 = h.slice(-2);
    if (last === "bounce" && w.york) w.york *= 2.4;
    if (last2.length === 2 && last2.every(x => x === "good" || x === "bounce") && w.slow) w.slow *= 1.9;
    if (last === "slow" && w.good) w.good *= 1.6;
    if (isSpin(bowl)) {
      if (last === "stock" && w.flight) w.flight *= 1.5;
      if (last === "flight" && w.googly) w.googly *= 1.7;
    }
  }
  m.aiLine = "off";
  if (smartT(m, inn.bowl) && !m.sk) { const H = m.hint || hints(m, inn); if (H) {
    if (H._lam != null && NB_W && TB(m, inn) >= 12 && !(m.nbOff && m.nbOff[inn.bowl])) { /* v371 neural brain: compare the options with each other (learned wicket value + one-ball-ahead set-ups) */
      const vs = {}; for (const k in w) { const a = H[k + "@off"], b = H[k + "@st"]; const v = Math.min(a ? (a.v2 != null ? a.v2 : a.v) : 1e9, b ? (b.v2 != null ? b.v2 : b.v) : 1e9); if (v < 1e8) vs[k] = v; }
      const ks2 = Object.keys(vs); if (ks2.length) { const mu = ks2.reduce((x, k) => x + vs[k], 0) / ks2.length, sc = 3 * Math.sqrt(9 / Math.max(4, H._lam)); for (const k of ks2) w[k] *= clamp(Math.exp(-(vs[k] - mu) * sc), .3, 3); }
    } else for (const k in w) { const a = H[k + "@off"], b = H[k + "@st"], v = Math.min(a ? a.v : 9, b ? b.v : 9); if (v < 9) w[k] *= clamp(Math.exp(-(v - .9) * 3), .4, 2); } } }
  if (inn.cust && inn.spots && FE(m, inn.bowl, "bf")) { // bowl into the strength of the field: the ball most of the batters' shots will find a fielder from
    const F = spotsToF(inn.spots, inn.fld), ro = {}; let av = 0, n = 0; for (const k in w) { ro[k] = fieldRead(F, REG_W[k] || REG_W.good).open; av += ro[k]; n++; } av /= Math.max(1, n);
    for (const k in w) w[k] *= Math.exp(-2.2 * (ro[k] - av));
  }
  try { residualBowlApply(m, inn, w); } catch (e) {}
  const cut = adapt(m, inn, w), d = pickW(w);
  if (!m.sk) { const H = m.hint; if (H && H[d + "@st"] && H[d + "@off"]) m.aiLine = H[d + "@st"].v < H[d + "@off"].v - .02 && rnd() < .8 ? "st" : rnd() < .2 ? "st" : "off"; else m.aiLine = rnd() < .3 && d !== "wide" ? "st" : "off"; }
  if (inn.cust && inn.spots && FE(m, inn.bowl, "bf") && !m.sk) { const F = spotsToF(inn.spots, inn.fld), o = fieldRead(F, { cover: 1, point: 1, third: 1 }).open, l = fieldRead(F, { leg: 1, fine: 1 }).open; if (o + .25 < l && d !== "wide") m.aiLine = "off"; else if (l + .25 < o) m.aiLine = "st"; } // the packed side is where he bowls
  if (cut && d !== cut[0]) { m.lrs = m.lrs || {}; const key = inn.st + ":" + cut[0]; if (!m.lrs[key]) { m.lrs[key] = 1; say(m, `🧠 ${inn.bowl} change the plan — no more ${FAMN[cut[0]]} to ${last(inn.st)}, he's been punishing them.`, "info"); } }
  return d;
}
/* the captain looks at where the striker scores and moves one fielder from a quiet area to a gap he keeps finding (the new field must be legal) */
const isFrontlineBowler = i => P[i] && (P[i][1] === "BOWL" || (P[i][1] === "AR" && (_BOWL_AR_SET.has(P[i][0]) || _GENUINE_BAT_BOWL.has(P[i][0])) && bowlSkill(i) >= 75));

/* v620: the computer captain's starting fields: a spinner gets long-on, long-off, deep midwicket and a sweeper on the cover rope, a fast bowler gets third man and fine leg */
const AIF620 = {
  spin1: ["Long-off", "Long-on", "Deep midwicket", "Deep cover", "Slip", "Point", "Cover", "Midwicket", "Short fine leg"],
  pace1: ["Third man", "Deep cover", "Long-on", "Deep square leg", "Point", "Cover", "Mid-off", "Midwicket", "Short fine leg"],
  spin2: ["Long-off", "Long-on", "Deep midwicket", "Deep square leg", "Deep cover", "Slip", "Point", "Cover", "Short fine leg"],
  pace2: ["Third man", "Deep cover", "Long-off", "Long-on", "Deep midwicket", "Point", "Cover", "Midwicket", "Short fine leg"]
};
function aiBase620(m, inn, ph) {
  const b = presetSpots(inn.fld, ph), sp = inn.bow != null && isSpin(inn.bow);
  if ((ph === 1 && inn.fld === "def") || (ph > 1 && inn.fld === "death")) { const x = AIF620[(sp ? "spin" : "pace") + (ph > 1 ? 2 : 1)].slice(); return spotsLegal(x, ph) ? b : x; }
  if (ph === 0 && sp && b && b.includes("Gully") && !b.includes("Midwicket")) { const x = b.map(n => n === "Gully" ? "Midwicket" : n); if (!spotsLegal(x, ph)) return x; }
  return b;
}
/* ---------- v620: the captain's fielding brain ----------
   It takes the shots this batter is likely to play to this bowler (his real scoring areas, what he did today, where he keeps aiming), flies each ball with the same path the match uses,
   notes which position reaches it and when, and looks for the nine places that give away the fewest runs and win the most catches. */
const FB620 = { wk: 5.5, look: .55, n: 84 };
let _slotXY = {};
function slotMen620(inn, R) { // every position once, where the match really puts him
  const fa = Math.round(fieldSubAvg(inn)), k = R + "|" + fa; if (_slotXY[k]) return _slotXY[k]; const names = Object.keys(SLOT_MAP), out = {}; let bow = null;
  for (let i = 0; i < names.length; i += 9) { const nine = names.slice(i, i + 9); while (nine.length < 9) nine.push(names[nine.length]); const M9 = men615({ ...inn, spots: nine, fld: "bal" }, R); nine.forEach((n, j) => { out[n] = M9[j]; }); bow = M9[9]; }
  if (Object.keys(_slotXY).length > 40) _slotXY = {}; return _slotXY[k] = { men: out, bow };
}
function balls620(m, inn, W, ph) { // [direction, speed, up, weight]
  const L = [], bat = inn.st, sp = isSpin(inn.bow), K = PH615K, pw = clamp(1 + (ATT(bat).pw - 78) * .0022, .86, 1.05), tail = shotProf(bat).tail, loft = tail ? .2 : ph === 2 ? .5 : ph === 1 ? .36 : .34; let tot = 0; for (const g in W) tot += W[g];
  const put = (a, w, lf) => { const b = back620(a), pq = [[1, .34], [.965, .42], [.83, .24]]; for (const [q, c] of pq) { if (lf > 0) L.push([a, K.hard * .955 * b * q * pw, q < .9 ? 41 : 31, w * c * lf]); if (lf < 1) L.push([a, K.neu * .955 * (.3 + .7 * b) * q, 2, w * c * (1 - lf)]); } };
  const A = (inn.aimH || []).filter(x => x[3] === bat && inn.B - x[0] <= 30).slice(-8), B = (inn.aimH || []).filter(x => x[3] !== bat && inn.B - x[0] <= 12).slice(-3); let sh = Math.min(.68, A.length * .11 + B.length * .04);
  if (A.length + B.length) { let s = 0; const ws = A.map((x, i) => [x, 1 + i * .25]).concat(B.map(x => [x, .4])); for (const [, w] of ws) s += w; for (const [x, w] of ws) for (const d of [-9, 0, 9]) put((x[1] + d + 360) % 360, sh * w / s / 3, x[2] === "hard" ? .8 : .15); }
  for (const g in W) { const [lo, hi] = REG[g]; for (const t of [.12, .5, .88]) put(lo + (hi - lo) * t, (1 - sh) * W[g] / tot / 3, g === "third" ? 0 : g === "fine" ? loft * .5 : loft); }
  return L;
}
function solveField620(m, inn, ph, W, starts, maxMoves, gain) {
  const R = m.venue && m.venue.r > 50 ? m.venue.r : 68, { men, bow } = slotMen620(inn, R), names = Object.keys(SLOT_MAP), spin9 = isSpin(inn.bow), all = names.concat("_b"), balls = balls620(m, inn, W, ph), T = []; // T[ball] = { slot: [time, chance, value], none }
  for (const [a, v0, up, w] of balls) {
    const t = a * Math.PI / 180, dx = Math.sin(t), dz = -Math.cos(t), e = up * Math.PI / 180; let vh = v0 * Math.cos(e), vy = v0 * Math.sin(e), air = up > 6, first = air, h = air ? .8 : 0, d = 0, time = 0, end = 4; const dt = .06, got = {};
    while (time < 9) {
      time += dt; if (air) { const v = Math.hypot(vh, vy); vh -= PH615.drag * v * vh * dt; vy -= (PH615.grav + PH615.drag * v * vy) * dt; h += vy * dt; if (h <= 0) { h = 0; first = false; vh *= up > 20 ? .55 : .82; vy = -vy * .35; if (vy < 1.2) air = false; } } else vh -= (1.7 + .0048 * vh * vh) * dt;
      if (vh <= .3) { end = 2; break; } d += vh * dt; const x = dx * d, z = dz * d; if (Math.hypot(x, z - 10) >= R) { end = first && h > .4 ? 6 : 4; break; }
      for (const n of all) { if (got[n]) continue; const f = n === "_b" ? bow : men[n], high = first && up > 6, gap = Math.hypot(f.x - x, f.z - z), can = Math.max(0, time - f.re - (high ? .25 : 0)) * f.v * (high ? PH615K.judge : 1), dive = first && h > .15 ? 1.1 : 1.3; if (gap > can + dive || h > (f.deep ? 2.5 : 2.3)) continue;
        const hard = clamp((gap - can) / dive, 0, 1), rush = Math.max(0, vh - 17); if (high) got[n] = [time, clamp(.97 - hard * .42 - rush * .014 - (f.bow ? .18 : 0), .15, .97), -FB620.wk]; else got[n] = [time, clamp(1.02 - hard * .38 - rush * .021 - (f.bow ? .2 : 0), .12, .99), +(finish615({ x, z, T: time, f }).o === "d" ? 0 : finish615({ x, z, T: time, f }).o)]; }
    }
    T.push({ w, got, end });
  }
  const cost = sp => { let c = 0; for (const b of T) { const q = []; if (b.got._b) q.push(b.got._b); for (const n of sp) if (b.got[n]) q.push(b.got[n]); if (q.length > 1) q.sort((x, y) => x[0] - y[0]); let p = 1, v = 0; for (const g of q) { v += p * g[1] * g[2]; p *= 1 - g[1]; if (p < .02) break; } c += b.w * (v + p * b.end); } let odd = 0; if (ph > 0) for (const n of sp) odd += n === "Slip" ? (spin9 || ph < 2 ? .05 : .12) : n === "Gully" ? .035 : n === "Third man" && spin9 ? .07 : 0; return c + odd + FB620.look * fieldSpreadPen(sp); };
  let out = null; const ov = Math.floor(inn.B / 6), keepSlip = !isSpin(inn.bow) && ov < 2, ok = sp => !spotsLegal(sp, ph) && (!keepSlip || sp.includes("Slip"));
  for (const start of starts) { let cur9 = start.slice(), cc = cost(cur9); const c0 = cc, moves = [];
  for (let k = 0; k < maxMoves; k++) { let best = null, bc = cc - gain; for (let i = 0; i < 9; i++) for (const n of names) { if (cur9.includes(n)) continue; const y = cur9.slice(); y[i] = n; if (!ok(y)) continue; const c = cost(y); if (c < bc) { bc = c; best = [y, cur9[i], n]; } } if (!best) break; cur9 = best[0]; cc = bc; moves.push([best[1], best[2]]); }
  if (!out || cc < out.cost) out = { spots: cur9, cost: cc, from: c0, moves }; }
  return out;
}
function brainOn620(m, inn) { return !!m.tac && !m.fc && !m.nets && m.lvl !== "easy" && !m.sim && !(m.hum && !m.hum[m.a] && !m.hum[m.b]) && inn && inn.st != null && inn.bow != null && !inn.so; }
/* during the over: after each ball, one man may move if it clearly helps (at most two in an over) */
function brainShift620(m, inn, ph) {
  const seen = (inn.aimH || []).filter(x => x[3] === inn.st && inn.B - x[0] <= 30).length; if (!seen || inn._fb620 === inn.B || inn.shCnt >= 2) return false; inn._fb620 = inn.B;
  const W = weights620(m, inn), z = solveField620(m, inn, ph, W, [inn.spots], 1, .10); if (!z.moves.length) return false; const [from, to] = z.moves[0];
  inn.spots = z.spots; inn.fld = fldOfSpots(z.spots); inn.shCnt++; inn.fmv = { to, from, B: inn.B, why: "habit" }; say(m, `🧢 ${inn.bowl} captain has watched ${last(inn.st)}: ${from} moves to ${to}.`, "info"); return true;
}
function weights620(m, inn) { let W = null; const k = inn.spots, c = inn.cust, f = inn.memSaid; WCATCH620 = x => { W = x; }; try { aiTweakField(m, inn); } catch (e) {} WCATCH620 = null; inn.spots = k; inn.cust = c; inn.memSaid = f || inn.memSaid; return W || { ...REG_W[isSpin(inn.bow) ? "spin" : "good"], third: 5, point: 10, fine: 8 }; }
let WCATCH620 = null;
function aiTweakField(m, inn, shift36=false) {
  const old36=inn.spots;
  const trap36=_alphaCrWeightFor(m,inn.bowl)&&AlphaCr?.trap36?.(_acApi,m,inn);
  const ph=phaseOf(m,inn),base=shift36?old36:aiBase620(m,inn,ph);
  if(!base||spotsLegal(base,ph))return false;
  const b = m.lr && m.lr[inn.st];
  const sp = inn.bow != null && isSpin(inn.bow);
  const prof = inn.st != null ? shotProf(inn.st) : {};
  let W = {};
  // 1. Base weights from bowler type & striker archetype
  const baseW = sp ? REG_W.spin : (inn.bow != null && SPEC[nm(inn.bow)] && SPEC[nm(inn.bow)].startsWith("bounce")) ? REG_W.bounce : (inn.bow != null && SPEC[nm(inn.bow)] && SPEC[nm(inn.bow)].startsWith("york")) ? REG_W.york : REG_W.good;
  for (const g of ["cover", "straight", "leg", "point", "fine", "third"]) W[g] = baseW[g] || 5;
  if (sp && (prof.sweep || prof.spinHitter)) { W.leg = (W.leg || 0) + 22; W.fine = (W.fine || 0) + 16; }
  if (prof.power) { W.leg = (W.leg || 0) + 18; W.straight = (W.straight || 0) + 14; }
  if (prof.classical) { W.cover = (W.cover || 0) + 18; W.straight = (W.straight || 0) + 12; }
  if (prof.scoop || prof.ramp) { W.fine = (W.fine || 0) + 20; W.third = (W.third || 0) + 12; }

  // 2. Real IPL shot-tracking profile of the striker
  if (inn.st != null && PROF.s[nm(inn.st)]) {
    const SR = { cut: "point", drive: "cover", flick: "leg", onDrive: "straight", pull: "leg", slog: "leg", sweep: "fine" };
    for (const sh in SR) {
      const e = PROF.s[nm(inn.st)][sh];
      if (e) W[SR[sh]] = (W[SR[sh]] || 0) + e[0] * e[1] * 25;
    }
  }
  // 3. In-match wagon-wheel learning (where this striker has actually scored boundaries today!)
  if (b && b.a.length >= 1) {
    for (const [a, r] of b.a) {
      const g = Object.keys(REG).find(k => inReg(a, REG[k][0], REG[k][1]));
      if (g) W[g] = (W[g] || 0) + r * 6;
    }
  }

  // 4. v370 memory: where this batter has scored his runs in every match played (people's habits included)
  let memG = null; if (inn.st != null && !m.nets) { let tot = 0; const pr = {}; for (const g in REG) { const v = (PAT[inn.st + "_" + g] || [0])[0]; pr[g] = v; tot += v; }
    if (tot >= 40) { for (const g in pr) { const sh = pr[g] / tot; W[g] = (W[g] || 0) + sh * 40; if (sh >= .32 && (!memG || sh > memG[1])) memG = [g, sh]; } } }
  if (memG && !(inn.memSaid && inn.memSaid[inn.st])) { (inn.memSaid = inn.memSaid || {})[inn.st] = 1; const GN = { cover: "the covers", straight: "down the ground", leg: "the leg side", point: "point", third: "third man", fine: "fine leg" };
    say(m, `🧠 ${inn.bowl} remember where ${nm(inn.st)} scores: extra cover for ${GN[memG[0]]} (${Math.round(memG[1] * 100)}% of his runs).`, "info"); }
  // 5. v471 AlphaCr v2 Fielding 6-Zone Neural Head (PFZ)
  try {
    const acW = _alphaCrWeightFor(m, inn.bowl);
    if (acW && acW.PFZ && AlphaCr && AlphaCr.pickFieldZones) {
      const fz = AlphaCr.pickFieldZones(_acApi, m, inn, acW);
      if (fz && fz.weights) {
        for (const g in fz.weights) W[g] = (W[g] || 0) + fz.weights[g] * 0.55;
      }
    }
  } catch (e) {}
  if(trap36?.hot)W[trap36.hot]+=38;
  if(trap36?.delivery)W[trap36.zone]+=34;
  if (WCATCH620) { WCATCH620(W); return false; }
  if (!shift36 && brainOn620(m, inn)) { // v620: full search from the best ready-made fields
    try {
      let z = null; const S = [base, aiBase620(m, { ...inn, fld: ph ? "def" : "bal" }, ph), presetSpots("att", ph)]; if (ph) S.push(AIF620[(sp ? "spin" : "pace") + "2"]);
      const S9 = S.filter(st => st && !spotsLegal(st, ph)); if (S9.length) z = solveField620(m, inn, ph, W, S9, 7, .012);
      if (z && !spotsLegal(z.spots, ph)) { inn.cust = base.slice(); inn.spots = z.spots; return true; }
    } catch (e) { if (!aiTweakField.e) { aiTweakField.e = 1; console.error("field brain", e && e.stack); } }
  }
  const score=spArr=>{
    const F=spotsToF(spArr,inn.fld),r=fieldRead(F,W);
    const open=trap36?.zone&&!F.some(([a,d])=>d>.6&&inReg(a,...REG[trap36.zone]));
    return r.open-r.cov*.65+fieldSpreadPen(spArr)+(open?.13:0);
  };
  let curSpots = base.slice(), curSc = score(curSpots);
  // Perform up to 2 greedy legal fielder swaps to plug the striker's strongest scoring zones
  for (let pass = 0; pass < (shift36?1:2); pass++) {
    let best = null;
    for (let i = 0; i < 9; i++) {
      if (curSpots[i] === "Slip" && ph === 0 && !sp) continue; // keep slip in PP for pacers
      for (const n of Object.keys(SLOT_MAP)) {
        if (curSpots.includes(n)) continue;
        if (n === "Gully" && (sp || ph > 0)) continue; if (sp && n === "Third man" && (W.third || 0) < .2 * Object.values(W).reduce((a, x) => a + x, 0)) continue; /* v620: no gully or deep third man for a spinner, unless this batter really scores there */
        const isDeepOld = (SLOT_MAP[curSpots[i]] ? SLOT_MAP[curSpots[i]][1] : 0) > .6;
        const isDeepNew = (SLOT_MAP[n] ? SLOT_MAP[n][1] : 0) > .6;
        if (isDeepOld !== isDeepNew) continue;
        const cand = curSpots.slice(); cand[i] = n;
        if (spotsLegal(cand, ph)) continue;
        const v = score(cand);
        if (v < curSc - .025) { curSc = v; best = cand; }
      }
    }
    if (best) curSpots = best; else break;
  }
  if(shift36&&curSpots.every((v,i)=>v===old36[i]))return false;
  if(spotsLegal(curSpots,ph))return false;
  if(!shift36||!inn.cust)inn.cust=base.slice();
  inn.spots=curSpots;return true;
}

const hardLv = (m, t) => (m.lvl === "hard" || m.lvl === "legend" || process.env.AI_HARDLV === "1") && !!(m.aiT && m.aiT[t]) || STYT(m, t) === "hPro";

function aiField(m, inn, nextBowl) {
  { const sty = STYT(m, inn.bowl), fa0 = fieldsAllowed(m, inn); if (sty === "rnd") return pick(fa0); if (sty === "atk" && fa0.includes("att")) return "att"; if (sty === "dfn") return fa0.includes("def") ? "def" : fa0[fa0.length - 1]; if (sty === "hAtk") return fa0.includes("att") ? "att" : "bal"; if (sty === "hCau") return fa0.includes("def") ? "def" : "bal"; }
  const acW = _alphaCrWeightFor(m, inn.bowl);
  if (acW) {
    try {
      const acOpts = Object.assign({}, m.acOpts && m.acOpts[inn.bowl] ? m.acOpts[inn.bowl] : null, nextBowl != null ? { bowl: nextBowl } : null);
      const rf = AlphaCr.pickFieldFull ? AlphaCr.pickFieldFull(_acApi, m, inn, acW, acOpts) : { pick: AlphaCr.pickField(_acApi, m, inn, acW, acOpts) };
      if (rf && rf.pick && fieldsAllowed(m, inn).includes(rf.pick)) {
        if (m._acTrace && rf.x && rf.probs) m._acTrace.push({ t: "fld", x: rf.x, probs: rf.probs, allowed: rf.allowed, pick: rf.pick, team: inn.bowl });
        return rf.pick;
      }
    } catch (e) {}
  }
  const fa = fieldsAllowed(m, inn), stB = inn.bt[inn.st], nb = stB && stB.b < 3, left = TB(m, inn) - inn.B;
  const stSk = inn.st != null ? batSkill(inn.st) : 75, nsB = inn.ns != null ? inn.bt[inn.ns] : null;
  const setBatter = (stB && (stB.b >= 8 || stB.r >= 20 || (stSk >= 89 && stB.b >= 4))) || (nsB && nsB.r >= 22);
  const isTail = stSk < 58;
  let w = fa.includes("death") ? { death: 68, def: 24, bal: 6, att: 2 } : fa.includes("def") ? { bal: 26, def: 60, att: 14 } : { att: 45, bal: 55 };
  if (inn.B >= TB(m, inn) * 0.6 && !isTail) {
    if (w.def) w.def += 28;
    if (w.death) w.death += 30;
    if (w.bal) w.bal *= 0.6;
  }

  // 1. Tailender on strike: bring fielders in to attack the stumps and deny easy single rotation!
  if (isTail) {
    w.att = (w.att || 0) + 65;
    w.bal = (w.bal || 0) + 35;
    if (w.def) w.def *= 0.25;
    if (w.death) w.death *= 0.25;
  } else if (setBatter) {
    // 2. Set batter or superstar on strike: protect the boundary rope!
    if (fa.includes("death")) { w.death = (w.death || 0) + 55; w.def = (w.def || 0) + 25; w.att = 0; w.bal = (w.bal || 0) * 0.3; }
    else if (fa.includes("def")) { w.def = (w.def || 0) + 55; w.bal = (w.bal || 0) + 15; w.att = 0; }
    else { w.bal = (w.bal || 0) + 45; w.att = (w.att || 0) * 0.45; }
  } else if (nb && !fa.includes("death")) {
    // 3. Fresh batter at the crease in Powerplay / Middle overs: attacking catching cordon
    w.att = (w.att || 0) + 30;
  }

  if (chase(m) && left <= 24) { // defending a total: read the equation
    const rpb = (m.tgt - inn.R) / Math.max(1, left), wl = inn.xi.length - 1 - inn.W;
    if (rpb > 1.45) { w.def = (w.def || 0) + 40; w.death = (w.death || 0) + 50; w.att = 0; }
    else if ((m.tgt - inn.R) <= 3 || (rpb < 0.75 && !setBatter)) { w.att = (w.att || 0) + 75; if (w.def) w.def *= 0.15; if (w.death) w.death *= 0.15; } // save the single!
  }
  { const Bn = BT(m, inn.bowl); { const f = FORM(m, inn.bowl); if (f && w.att && f.L >= 2) w.att *= 1 + .05 * Math.min(f.L, 3); } if (w.att) w.att *= bt1(Bn, "field_att"); if (w.def) w.def *= bt1(Bn, "field_def"); if (w.death) w.death *= bt1(Bn, "field_def"); }
  const b = m.lr && m.lr[inn.st];
  if (b && b.a.length >= 2) { // put fielders where this batter keeps scoring
    for (const k in w) { let cov = 0, tot = 0; for (const [a, r] of b.a) { const g = gaps(a, k); tot += r; if ((r >= 4 ? g.deep : Math.min(g.inner, g.deep)) < 14) cov += r; } w[k] *= .5 + 2 * cov / Math.max(1, tot); }
  }
  for (const k in w) if (!fa.includes(k)) delete w[k];
  return pickW(w);
}

let LOOK_W = +process.env.AI_LOOKW || 2, LOOK_N = Math.max(3, Math.min(12, +process.env.AI_LOOK || 6)), lookBusy = false, LOOKT = null; const setLookTeams = a => { LOOKT = a ? new Set(a) : null; };
function lookCost(m, cand) {
  let sum = 0, n = 0;
  for (let s = 0; s < LOOK_N; s++) {
    let cl; try { cl = structuredClone(m); } catch (e) { return null; }
    cl.look = false; cl.sim = true; cl.sk = false; cl.ch = {}; let now = (cl.at || 0) + 1000;
    try {
      const ci0 = cur(cl), f = aiField(cl, ci0); setBowler(cl, cand, f, now); const ci = cur(cl), b0 = ci.B, r0 = ci.R, w0 = ci.W;
      for (let g = 0; g < 120 && cl.ph === "inn" && cur(cl) === ci && ci.B < b0 + 6 && cl.need !== "bowler"; g++) { now += 4000; step(cl, now, () => false); }
      sum += (ci.R - r0) - 18 * (ci.W - w0); n++;
    } catch (e) { return null; }
  }
  return n ? sum / n : null;
}

function crBowlNow(m, inn, e) {
  if (m.fc) { if (!m.cr || inn.bowl !== m.cr.team) return false; const ci = m.cr.i, role = P[ci] && P[ci][1]; if (!e.includes(ci) || !(role === "BOWL" || (role === "AR" && bowlSkill(ci) >= 50))) return false; const o = Math.floor(inn.B / 6), done = Math.floor(((inn.bw[ci] && inn.bw[ci].b) || 0) / 6), cap = role === "BOWL" ? 30 : 18, sp = fcSpell(inn, ci, o), w = (inn.bw[ci] && inn.bw[ci].w) || 0, eco = done ? inn.bw[ci].r / done : 0;
    if (done >= cap || (role === "AR" && bowlSkill(ci) < 58) || (sp >= 4 && eco > 4.6 && !w)) return false; /* a captain rests a bowler who is being hit, and nobody bowls 50 overs */
    return fcFresh(inn, ci, o) && (sp > 0 || fcRest(inn, ci, o) >= 6 || o < 2); }
  /* v310: a career bowler bowls his full quota, spread across the innings (new ball, middle and death for a bowler) */
  if (!m.cr || inn.bowl !== m.cr.team) return false;
  const ci = m.cr.i, role = P[ci] && P[ci][1];
  if (!e.includes(ci) || !(role === "BOWL" || (role === "AR" && bowlSkill(ci) >= 50))) return false;
  const q = quota(m), done = Math.floor(((inn.bw[ci] && inn.bw[ci].b) || 0) / 6), ov = Math.floor(inn.B / 6);
  if (done >= q) return false;
  const lead = role === "BOWL" ? 1 : Math.round(m.ov * .3);
  const due = k => Math.min(m.ov - 1, lead + Math.round(k * Math.max(1, (m.ov - 1 - lead) / Math.max(1, q - 1))));
  return ov >= due(done) || m.ov - ov <= (q - done) * 2;
}
function aiBowler(m, inn) {
  const e = eligible(m, inn); if (e.length <= 1) return e[0];
  if (crBowlNow(m, inn, e)) return m.cr.i;
  if (m.nets && m.nets.mode === "bat") { /* nets: the net bowlers suit the drill */
    const want = m.nets.drill === "spin" ? e.filter(isSpin) : ["pace", "york", "short", "swing", "death"].includes(m.nets.drill) ? e.filter(i => !isSpin(i)) : e;
    const pool = (want.length ? want : e).slice().sort((a, b) => bowlSkill(b) - bowlSkill(a)).slice(0, 4);
    return pool[Math.floor(rnd() * pool.length)];
  }
  if (STYT(m, inn.bowl) === "rnd") return e[Math.floor(rnd() * e.length)];
  if (STYT(m, inn.bowl) === "hFav") return e.slice().sort((a, b) => bowlSkill(b) - bowlSkill(a))[0];
  const acW = _alphaCrWeightFor(m, inn.bowl);
  if (acW) {
    try {
      const b = AlphaCr.pickBowler(_acApi, m, inn, acW, m.acOpts && m.acOpts[inn.bowl]);
      if (b != null && e.includes(b)) return b;
    } catch (e) {}
  }
  const q = quota(m), N = TB(m, inn) / 6, o = Math.floor(inn.B / 6), left = N - o, lo = inn.lo || [];
  const used = i => inn.bw[i] ? Math.floor(inn.bw[i].b / 6) : 0, rem = i => Math.max(0, q - used(i));
  const dStart = Math.ceil(N * .8), ppEnd = Math.ceil(N * .3), phase = inn.so ? "death" : o >= dStart ? "death" : o < ppEnd ? "pp" : "mid";

  // Distinguish true frontline bowlers (specialist BOWL + genuine bowling ARs with bowlSkill >= 75) from weak part-time ARs
  const frontBw = inn.bx.filter(i => isFrontlineBowler(i) && rem(i) > 0);
  const frontCap = frontBw.reduce((a, j) => a + rem(j), 0);
  const realBw = inn.bx.filter(i => isBowler(i) && rem(i) > 0);
  const realCap = realBw.reduce((a, j) => a + rem(j), 0);

  // Urgent situation: chasing team needs <= 18 runs or <= 5.2 RPO, or 5+ wickets down -> unlock all strike bowlers immediately!
  const urgentSituation = inn.W >= 5 || (chase(m) && (m.tgt - inn.R) <= Math.max(18, left * 5.2));
  const res = {};
  const deathOversLeft = Math.max(0, N - Math.max(dStart, o + 1));
  let dl = (phase === "death" || urgentSituation) ? 0 : Math.min(deathOversLeft, Math.max(0, frontCap - (left - deathOversLeft)));
  if (q === 1) dl = Math.min(dl, 1); // In a 5-over match (q=1), reserve at most 1 death bowler for Over 5 so other strike pacers bowl Overs 1-2!
  if (dl > 0) {
    const maxPerDeathBowler = Math.max(1, Math.min(Math.ceil(q / 2), Math.ceil(dl / 2)));
    const deathRank = i => bowlSkill(i) + (isSpin(i) ? -14 : 8) + (arsenal(i).includes("Y") ? 7 : 0) + Math.max(0, (ATT(i).dt || 70) - 75) * 0.35 + (phaseShare(i)[2] - .25) * 60; // the real death bowlers are the ones saved for the end
    for (const i of (frontBw.length >= 2 ? frontBw : realBw).slice().sort((a, b) => deathRank(b) - deathRank(a))) {
      if (dl <= 0) break;
      const g = Math.min(rem(i), maxPerDeathBowler, dl);
      res[i] = g; dl -= g;
    }
  }

  const spell = i => { let c = 0; for (let k = o - 2; k >= 0 && lo[k] === i; k -= 2) c++; return c; };
  const feasible = i => {
    const Rm = left - 1; if (Rm <= 0) return true;
    const cands = frontCap >= left ? frontBw : realCap >= left ? realBw : inn.bx.filter(x => P[x][1] !== "WK" && rem(x) > 0);
    let cap = 0; for (const j of cands) { const c = rem(j) - (j === i ? 1 : 0); if (c > 0) cap += Math.min(c, j === i ? Math.floor(Rm / 2) : Math.ceil(Rm / 2)); }
    return cap >= Rm;
  };
  const mu = m.lr && m.lr[inn.st], nb = inn.bt[inn.st] && inn.bt[inn.st].b < 4;

  const sc = i => {
    const sp = isSpin(i), W = inn.bw[i], front = isFrontlineBowler(i);
    let v = bowlSkill(i);

    // 1. Phase-role discipline: Pace in Powerplay & Death, Spin in Middle Overs
    if (phase === "pp") {
      if (!sp && front) {
        const k = paceKind(i), hasNewBallSpec = SPEC[nm(i)] && SPEC[nm(i)].includes("n");
        v += 14 + (k === "swing" || hasNewBallSpec ? 10 : 0) + (o <= 1 && bowlSkill(i) >= 85 ? 8 : 0);
      } else if (sp) {
        // Keep spinners out of the first 2 overs of the new ball unless it is a dry raging turner
        v += (o < Math.max(1, ppEnd - 1)) ? (m.pitch === "dry" ? -5 : -18) : (turnsAway(i, inn.st) ? 2 : -5);
      }
    } else if (phase === "mid") {
      if (sp && front) {
        v += 10 + (turnsAway(i, inn.st) ? 7 : 0);
      } else if (!sp && paceKind(i) === "fast" && nb) {
        v += 8; // express enforcer to a newly arrived batter
      } else if (!sp && front) {
        v += 4; // a seamer through the middle is a real option
      }
    } else if (phase === "death") {
      if (!sp && front) {
        const ars = arsenal(i);
        v += 18 + (ars.includes("Y") ? 10 : 0) + (ars.includes("S") ? 5 : 0) + Math.max(0, (ATT(i).dt || 70) - 75) * 0.45;
      } else if (sp) {
        v -= 35; // strictly avoid spin at the death when frontline pacers are available
      }
    }

    if (FE(m, inn.bowl, "rp")) {
      const po = PROF.o[nm(i)], pk = phase === "pp" ? "pp" : phase === "death" ? "dth" : "mid", pb = inn.st != null ? PROF.b[nm(inn.st)] : null;
      if (po && po[pk]) v += Math.max(-8, Math.min(8, 14 * (1 - po[pk][0]) + 8 * (po[pk][1] - 1)));
      if (pb && pb[sp ? "spin" : "pace"]) { const f = pb[sp ? "spin" : "pace"]; v += Math.max(-6, Math.min(6, 10 * (1 - f[0]) + 6 * (f[1] - 1))); }
    }

    // 2. Quota Urgency vs Death Reservation
    // Notice: if a death bowler still has their full quota (rem(i) === q and q >= 2) in the Powerplay, let them bowl their opening spell!
    const allowOpeningSpell = phase === "pp" && q >= 2 && rem(i) > (q >= 3 ? q - 2 : q - 1) && phaseShare(i)[0] >= .2; // Bumrah takes an early over; Pathirana / Harshal don't
    const maxPossibleAfterThis = Math.ceil((left - 1) / 2);
    if (front && rem(i) > maxPossibleAfterThis) {
      v += 65 + (bowlSkill(i) >= 88 ? 20 : 0); // Must bowl THIS over or quota is permanently lost!
    } else if (phase === "death" && left === 4 && rem(i) === 2 && res[i] && bowlSkill(i) >= 90 && !urgentSituation) {
      v -= 8; // In Over 17 (4 overs left), hold #1 death ace for Overs 18 & 20 so he bowls the final over!
    } else if (res[i] && rem(i) - 1 < res[i] && !allowOpeningSpell) {
      v -= 32; // Save their remaining overs for the death
    }

    // 3. Never bowl weak batting-ARs or part-timers ahead of frontline bowlers when frontline bowlers cover remaining overs!
    if (!front) {
      const missing = Math.max(0, left - frontCap);
      const midLeft = Math.max(0, dStart - o);
      if (missing > 0 && phase === "mid" && !urgentSituation) {
        const mustBowlNow = midLeft <= missing * 2;
        v += (mustBowlNow ? 75 : 32) + (W && W.b > 0 ? 12 : 0) + (SPINK[nm(i)] ? 6 : 0);
      } else if (missing > 0 && left <= missing * 2) {
        v += 68 + (W && W.b > 0 ? 12 : 0);
      } else {
        v -= 65; // Frontline bowlers have plenty of overs: keep part-timers off the ball!
      }
    }

    { // bowl each man when his captain really uses him: new-ball swingers up front, enforcers in the middle, specialists at the death
      const ph = phase === "pp" ? 0 : phase === "mid" ? 1 : 2, sh = phaseShare(i), base = [.30, .50, .20][ph];
      const ovPh = (inn.lo || []).reduce((c, b, k) => c + (b === i && (k < ppEnd ? 0 : k >= dStart ? 2 : 1) === ph ? 1 : 0), 0);
      const want = sh[ph] * Math.min(q, typOvers(i));
      v += 40 * (sh[ph] - base) + (want - ovPh >= .5 ? 6 : want - ovPh <= -.5 ? -8 : 0);
      if (used(i) >= typOvers(i) && !urgentSituation) v -= 26; // a part-time all-rounder has had his usual over or two
    }
    const sl = spell(i), mx = phase === "pp" ? 2 : 2; if (sl >= mx) v -= 16 * (sl - mx + 1); // 2-over spells so quicks stay fresh
    if (W && W.b >= 6) { const ec = W.r / (W.b / 6); v += (ec > 11.5 ? -8 : ec < 6.8 ? 5 : 0) + Math.min(8, W.w * 2.5); }
    v += (energy(inn, i) - 1) * 25;
    if (mu) { const t = sp ? mu.sp : mu.pc; if (t[0] >= 4) { const r = t[1] / t[0]; v += r > 1.8 ? -7 : r < .8 ? 5 : 0; } }
    if (phase === "death") { const dg = chase(m) ? (m.tgt - inn.R) / Math.max(1, TB(m, inn) - inn.B) : 0; v += (bowlSkill(i) - 80) * (left <= 2 || dg > 1.4 ? .35 : .15); }
    if (nb) v += (bowlSkill(i) - 80) * .18;
    v += muEdge(i, inn.st) * 14;
    { // who is at the crease: bowl the type the batters like least, hold back the type they feast on (striker counts double), and read the pitch
      const tw = (b, k) => { if (b == null || !P[b]) return 0; const [ts, w0] = traits(b), wk = (w0 || "").slice(0, -1); let x = 0;
        if (sp) { if (wk === "spin") x += 8; if (ts === "spin") x -= 7; } else { if (wk === "pace" || wk === "short" || wk === "york") x += wk === "pace" ? 8 : 4; if (ts === "pace") x -= 7; }
        const B0 = inn.bt[b]; if (B0 && B0.b >= 8 && B0.r / B0.b >= 1.6) { const t2 = m.lr && m.lr[b] && (sp ? m.lr[b].sp : m.lr[b].pc); if (t2 && t2[0] >= 5 && t2[1] / t2[0] >= 1.7) x -= 6; } // he is set and has been hitting this type: change it
        return x * k; };
      v += tw(inn.st, 1) + tw(inn.ns, .5);
      if ((m.pitch === "dry" || m.pitch === "slow") && sp) v += 5; else if ((m.pitch === "green" || m.pitch === "red") && !sp) v += 4.5; else if (m.pitch === "green" && sp) v -= 3;
      if (m.dew && m.cur % 2 === 1 && sp) v -= 4;
    }
    v += rem(i) * (o >= N * .5 ? 3.8 : 1.0);
    return v + rnd() * 5;
  };
  const frontE = e.filter(isFrontlineBowler);
  const baseE = (frontCap >= left && frontE.length) ? frontE : e;
  const ok = baseE.filter(feasible), pool = ok.length ? ok : baseE;
  const ranked = pool.map(i => [i, sc(i)]).sort((a, b) => b[1] - a[1]);
  if (m.look && (!LOOKT || LOOKT.has(inn.bowl)) && m.need === "bowler" && ranked.length > 1 && !lookBusy) {
    lookBusy = true;
    try { const top = ranked.slice(0, 3), cs = top.map(([i]) => lookCost(m, i)); if (cs.every(c => c != null)) { const mean = cs.reduce((a, b) => a + b, 0) / cs.length; let best = null; top.forEach(([i, s], k) => { const v = s - LOOK_W * (cs[k] - mean); if (!best || v > best[1]) best = [i, v]; }); return best[0]; } } catch (e) {} finally { lookBusy = false; }
  }
  return ranked[0][0];
}
/* ---------- the captain's brain ---------- */
const FL = (m, t, k) => { const b = m && m.bth && m.bth[t]; return !!(b && b[k]); }; // A/B test switches (abtest.js): per-team variants of the captain
/* features the AI may learn to use: each has a dial (x_<name>, 1 = off) evolved by the brain; above 1 the team uses the feature in that share of its matches (a steady choice per match) */
const FE = (m, t, k) => { if (FL(m, t, k)) return true; const b = m && m.bth && m.bth[t], d = b && b["x_" + k]; if (!(d > .95)) return false; let h = (m.id || 0) * 2654435761; for (const c of t + k) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ((h >>> 0) % 1000) / 1000 < Math.min(1, Math.max(0, (d - .95) * 2)); };
const smartT = (m, t) => !(m.basic && m.basic[t]); // m.basic: test switch to compare against the old captain
const top = (arr, n) => arr.slice().sort((a, b) => b - a).slice(0, n);
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const batStr = xi => avg(top(xi.map(batSkill), 7)), bowlStr = xi => avg(top(xi.map(bowlSkill), 5));
function aiToss(m) { // bat first when our batting beats their bowling by more than our bowling beats their batting; otherwise chase
  const me = m.toss.win, op = me === m.a ? m.b : m.a, A = m.xi[me], O = m.xi[op];
  if (!smartT(m, me)) return rnd() < .6 ? "bowl" : "bat";
  const batEdge = batStr(A) - bowlStr(O), bowlEdge = bowlStr(A) - batStr(O);
  const cond = (m.dew ? -3 : 0) + ((m.pitch === "dry" || m.pitch === "slow") ? 2 : 0); // dew: chase; dry pitch: bat first before it turns more
  if (FL(m, me, "v2")) return "bowl"; // variant: always chase
  return batEdge + cond > bowlEdge + 2.5 + (rnd() - .5) * 2 ? "bat" : "bowl";
}
const hitter = i => batSkill(i) + (P[i][1] === "AR" ? 4 : 0) + Math.min(6, ((STATS[nm(i)] || [0, 0, 0])[0] || 0) / 40);
function aiNextBat(m, inn, offline) { // who walks in: a finisher when runs are needed fast, an anchor after a collapse
  if (!inn || !inn.yet || !inn.yet.length) return null;
  const acW = _alphaCrWeightFor(m, inn.bat);
  if (acW) {
    try {
      const ib = (offline && !inn.so) ? impBatters(m, inn.bat) : [];
      const p = AlphaCr.pickNextBat(_acApi, m, inn, acW, inn.yet, ib, m.acOpts && m.acOpts[inn.bat]);
      if (p != null && (inn.yet.includes(p) || ib.includes(p))) return p;
    } catch (e) {}
  }
  const balls = TB(m, inn), left = balls - inn.B, death = inn.B >= balls * .72, rpb = chase(m) ? (m.tgt - inn.R) / Math.max(1, left) : 0;
  const pos = Object.keys(inn.bt).length + 1, fit = i => { const r = roleOf(i); return (r === "open" && pos >= 4) || (r === "fin" && pos <= 3) || (r === "anc" && pos >= 6) ? -12 : 0; }; // keep players in their usual spot
  const best = f => inn.yet.slice().sort((a, b) => (f(b) + fit(b)) - (f(a) + fit(a)))[0];
  if (offline && smartT(m, inn.bat) && !inn.so) {
    const ib = impBatters(m, inn.bat);
    const minW = m.ov <= 3 ? 1 : m.ov <= 6 ? 2 : 3;
    const minLeft = Math.max(2, Math.floor(balls * 0.12));
    if (ib.length && inn.W >= minW && left >= minLeft) {
      const c = ib.slice().sort((a, b) => batSkill(b) - batSkill(a))[0], y = best(batSkill);
      if (y == null || batSkill(c) > batSkill(y) + 4) return c;
    }
  }
  if (!smartT(m, inn.bat) || inn.yet.length < 2) return inn.yet[0];
  if (death || rpb > 1.45) return best(hitter);
  if (inn.W >= 3 && inn.B < balls * .45) return best(i => batSkill(i) + (P[i][1] === "BAT" || P[i][1] === "WK" ? 3 : 0)); // steady the ship
  return best(i => -inn.yet.indexOf(i) * 3); // the planned order, unless someone is badly out of position
}
function aiImpactBowler(m, inn, offline) { // bring a frontline bowler off the bench only when overs are needed or a stronger strike bowler is on the bench
  if (!offline || !smartT(m, inn.bowl) || inn.so) return null;
  const rawIb = impBowlers(m, inn.bowl); if (!rawIb.length) return null;
  const q = quota(m), left = TB(m, inn) / 6 - Math.floor(inn.B / 6);
  if (left < 1 || (left <= 1 && m.ov > 3)) return null;
  const rem = i => Math.max(0, q - (inn.bw[i] ? Math.floor(inn.bw[i].b / 6) : 0));
  const frontBw = inn.bx.filter(i => isFrontlineBowler(i) && rem(i) > 0);
  const frontCap = frontBw.reduce((t, i) => t + rem(i), 0);
  const realBowlers = inn.bx.filter(isBowler);
  const realCap = realBowlers.reduce((t, i) => t + rem(i), 0);
  let ib = frontCap >= left ? rawIb.filter(isFrontlineBowler) : rawIb;
  if (m.pitch === "green") ib = ib.filter(i => !isSpin(i) || frontCap < left);
  if (!ib.length) return null;
  const wkCount = inn.bx.filter(x => P[x][1] === "WK").length;
  const pool = inn.bx.filter(x => !inn.bw[x] && x !== inn.prev && !isFrontlineBowler(x) && !(P[x][1] === "WK" && wkCount <= 1));
  if (!pool.length) return null;
  // Never kick out a specialist batter in Innings 1 (we still have to bat!) if our XI bowlers + all-rounders already cover all overs
  if (m.cur === 0 && realCap >= left && realBowlers.length >= 5) return null;
  const c = ib.slice().sort((a, b) => bowlSkill(b) - bowlSkill(a))[0];
  const bestAvail = top(frontBw.filter(i => i !== inn.prev).map(bowlSkill), 1)[0] || 0;
  // In Innings 2 with >=4 frontline bowlers covering overs, only sub in a bench bowler if they are a clear upgrade (+5)
  if (m.cur === 1 && frontCap >= left && frontBw.length >= 4 && bowlSkill(c) < bestAvail + 5) return null;
  const acW = _alphaCrWeightFor(m, inn.bowl);
  if (acW) {
    try {
      const curBest = AlphaCr.pickBowler(_acApi, m, inn, acW, m.acOpts && m.acOpts[inn.bowl]);
      return AlphaCr.pickImpactBowler(_acApi, m, inn, acW, ib, curBest);
    } catch (e) {}
  }
  const minB = Math.min(6, Math.floor(TB(m, inn) * 0.25));
  if ((frontCap < left || realCap < left) && inn.B >= minB && bowlSkill(c) >= 74) return c;
  if (inn.B < TB(m, inn) * 0.65 && isFrontlineBowler(c) && bowlSkill(c) > bestAvail + 4) return c;
  return null;
}
function auto(m, offline) {
  const inn = cur(m);
  if (m.need === "call") return pick(["heads", "tails"]);
  if (m.need === "dec") return aiToss(m);
  if (m.need === "bowler") { const ib = aiImpactBowler(m, inn, offline); const _b = ib != null ? ib : aiBowler(m, inn); return { b: _b, f: aiField(m, inn, _b), auto: 1 }; }
  if (m.need === "bat") return aiNextBat(m, inn, offline);
  if (m.need === "open") return inn.xi.slice(0, 2);
  if (m.need === "bowl") return aiBowl(m, inn);
  if (m.need === "hit") return aiHit(m, inn);
}

function startInnings(m, k, now) {
  if (m.fc) return fcStart(m, k, now);
  const second = m.first === m.a ? m.b : m.a;
  const batT = k === 0 ? m.first : k === 1 ? second : k%2===0 ? m.inn[k-1].bat : m.inn[k-1].bowl, bowlT = batT === m.a ? m.b : m.a;
  const retired14 = new Set(m.inn.slice(2,k).filter(i=>i.bat===batT).flatMap(i=>Object.keys(i.bt).filter(id=>i.bt[id].out)));
  const pool14=m.xi[batT].filter(i=>!retired14.has(String(i)));
  const so = k >= 2, xiB = so ? (pool14.length>=3?pool14:m.xi[batT]).slice().sort((x, y) => batSkill(y) - batSkill(x)).slice(0, 3) : m.xi[batT];
  if (k === 0 && !m.nets && !m.scout) { try { m.scout = mindScout(m, null); } catch (e) { } } /* v370 */
  if (m._tacNext != null) { m.tac = m._tacNext; m._tacNext = undefined; } m.inn[k] = newInnings(batT, bowlT, xiB, m.xi[bowlT]); m.inn[k].so = so;
  if(k>=4){
    const last14=m.inn.slice(2,k).reverse().find(i=>i.bowl===bowlT);
    if(last14)m.inn[k].prev=last14.bow??last14.lo?.[0]??null;
  }
  m.cur = k; m.ph = "inn"; m.last = null; m.dv = null;
  if (!so && m._wl) { /* v455: tournament fast-bowler workload carryover (protected by Strength & Conditioning Coach) */
    const hasStr = !!(DEV_FX.teams && DEV_FX.teams[bowlT] && DEV_FX.teams[bowlT].staff && DEV_FX.teams[bowlT].staff.str);
    m.inn[k].en = m.inn[k].en || {};
    for (const pid of m.xi[bowlT]) {
      if (!isSpin(pid) && (m._wl[pid] || 0) >= 3) m.inn[k].en[pid] = hasStr ? 0.97 : 0.88;
    }
  }
  if (k % 2 === 1) m.tgt = m.inn[k - 1].R + 1;
  say(m, k === 0 ? `${batT} will bat first. ${m.ov} overs a side.` : k === 1 ? `${batT} need ${m.tgt} to win from ${m.ov * 6} balls.`
    : k%2===0 ? `⚡ SUPER OVER! ${batT} bat first: one over, two wickets.` : `${batT} need ${m.tgt} from the Super Over to win!`, "info");
  ask(m, "open", now, 15000);
}
/* v606: changing the field never starts the clock again. Only if it is nearly over, one time for a ball, there are 6 seconds left to choose the ball. */
function fldKeep(m) { if (!m.ch || m.ch.fldKept) return; const now = Date.now(); if (m.dl && m.dl < now + 6000) { m.dl = now + 6000; m.ch.fldKept = 1; } }
/* v606: 10 seconds are enough to choose the next bowler (20 before the first ball of an innings); opening the field gives the field time once */
const bowlerMs = (m, inn) => inn && inn.B === 0 ? 20000 : 10000;
function ask(m, need, now, ms) { m.br = 0; m.br9 = undefined; if (m.sp > 1 && (need === "pause" || need === "brk")) ms /= m.sp; /* computer v computer at 2x / 3x */ m.need = need; m.at = now; m.dl = ms > 0 ? now + ms : 0; m.ch = {}; m.n++; }

const PAUSE_MAX = 600000; // a pause holds for up to 10 minutes; nothing moves and nobody (people or AI) can act until it is resumed
const manualBat34=new WeakSet(),manualBowl34=new WeakSet();
function submit(m, team, k, v, now, manual34=false) {
  /* v619: the match was still held by this team's own pause (or while it reconnected) and the player already makes his choice: he is back, so it goes on. Every choice used to be refused without a word ("Who comes in?" stayed for ever) */
  if (m.pz && manual34 && m.pz.by === team && !m.pz.to) { const d = now - m.pz.at; if (m.dl) m.dl += d; if (m.at) m.at += d; m.pz = null; m.pzq = 0; say(m, `▶ ${team} is back — match resumed.`, "info"); }
  if (m.pz) return false;
  if (k === "brk") { if (m.need !== "brk" || (team !== m.a && team !== m.b)) return false; m.br9 = m.br9 || {}; m.br9[team] = Number(v) ? 1 : 0; if (Number(v) && !Object.values(m.br9).includes(0)) m.dl = Math.min(m.dl || now, now); return true; } /* v613: the break lasts until everybody is ready */
  if (k === "fldopen") {
    const I = cur(m); if (m.ph !== "inn" || !I || team !== I.bowl) return false;
    if ((m.need === "ball" && (!m.ch || !m.ch.bowl)) || m.need === "bowl" || m.need === "bowler") {
      m.ch = m.ch || {};
      if (!m.ch.fldUsed) {
        m.ch.fldUsed = 1;
        m.ch.fldOpen = 1;
        m.dl = Math.max(m.dl || 0, now + (m.fs || 30) * 1000);
        m.at = now;
      }
      return true;
    }
    return false;
  }
  if (k === "prebat") {
    const I = cur(m); if (m.ph !== "inn" || !I || team !== I.bat) return false;
    const parts = String(v || "").split("@");
    const pwr0 = parts[0] || "neu";
    const stc0 = Number(parts[1]) || 0;
    const wang0 = parts[2] != null && parts[2] !== "" ? Number(parts[2]) : NaN;
    m.ch = m.ch || {};
    m.ch.prePwr = pwr0;
    m.ch.preFoot = footOf(parts[3]);
    m.ch.preStance = clamp(stc0, -0.6, 0.6);
    I.lastPwr = pwr0;
    I.lastStance = m.ch.preStance;
    if (isFinite(wang0)) {
      m.ch.preWang = ((Math.round(wang0) % 360) + 360) % 360;
      I.lastWang = m.ch.preWang;
    }
    return true;
  }
  if (k === "ready") {
    const I = cur(m); if (m.ph !== "inn" || !I) return false;
    if (m.need === "bowl" && team === I.bat) { m.br = 1; return true; }
    if (m.need === "ball" && (team === I.bowl || team === I.bat)) { m.dl = now + (m.bs || 30) * 1000; m.at = now; return true; }
    return false;
  }
  if (k === "imp") { /* v294 IPL: the batting side may bring in its Impact Player at the end of an over (or at a wicket / before the innings, handled in "bat" / "open") */
    const I = cur(m), o = v && typeof v === "object" ? v : {};
    if (m.ph !== "inn" || !I || team !== I.bat || m.need !== "bowler") return false;
    if (o.skip) { m.impSkip = m.cur; return true; } if (o.hold) { m.impHoldAt = now; return true; } /* the batting captain is choosing: keep the window open */ /* "not now": stop asking for the rest of this innings (a wicket still offers it) */
    if (!I.yet.length) return false;
    const inId = Number(o.in), want = o.out != null ? Number(o.out) : null;
    if (!impBatters(m, team).includes(inId)) return false;
    const wkCnt = m.xi[team].filter(x => P[x][1] === "WK").length;
    const pool = I.xi.filter(x => x !== I.st && x !== I.ns && !(P[x][1] === "WK" && wkCnt <= 1 && P[inId][1] !== "WK"));
    const out = impactSwap(m, team, inId, pool, x => Math.max(batSkill(x), m.cur === 0 ? bowlSkill(x) : 0) + (I.bt[x] ? -500 : 0), want);
    if (out == null) return false;
    if (I.yet.includes(out)) { I.yet = I.yet.map(x => x === out ? inId : x); I.xi = I.xi.map(x => x === out ? inId : x); }
    else { const drop = I.yet.slice().sort((x, y) => batSkill(x) - batSkill(y))[0]; I.yet = I.yet.filter(x => x !== drop).concat([inId]); I.xi = I.xi.map(x => x === drop ? inId : x); } /* only 11 can bat: the weakest yet-to-bat steps aside */
    return true;
  }
  if (m.ph === "done" || k !== m.need && !(k === "ball" && m.need === "ball")) return false;
  if (v === "auto" && ["open", "bat", "bowler"].includes(k)) v = auto(m, true);
  const inn = cur(m);
  if (k === "call") { if (team !== m.a || !["heads", "tails"].includes(v)) return false; doCall(m, v, now); return true; }
  if (k === "dec") { if (team !== m.toss.win || !["bat", "bowl"].includes(v)) return false; doDec(m, v, now); return true; }
  if (k === "xi") {
    if ((team !== m.a && team !== m.b) || !m.ts || m.ts[team]) return false;
    const sq = [...new Set([...(m.xi[team] || []), ...(m.bench[team] || [])])], o = v && typeof v === "object" ? v : {};
    if (v === "auto" || !Array.isArray(o.xi)) { m.ts[team] = sheetFor(m, team); }
    else {
      let xi = [...new Set(o.xi.map(Number))].filter(i => sq.includes(i));
      if (xi.length !== 11 || (!m.cr || m.cr.lvl === "ipl") && xi.filter(isOS).length > 4) return false;
      if (m.cr && team === m.cr.team && sq.includes(m.cr.i) && !xi.includes(m.cr.i)) {
        const drop = xi.slice().reverse().find(i => !(P[i][1] === "WK" && xi.filter(x => P[x][1] === "WK").length <= 1 && P[m.cr.i][1] !== "WK"));
        if (drop != null) xi = xi.map(x => x === drop ? m.cr.i : x);
      }
      if (sq.some(i => P[i][1] === "WK") && !xi.some(i => P[i][1] === "WK")) return false;
      const bench = sq.filter(i => !xi.includes(i)), want = Math.min(5, bench.length);
      let subs = [...new Set((Array.isArray(o.subs) ? o.subs : o.imp != null ? [o.imp] : []).map(Number))].filter(i => bench.includes(i)).slice(0, 5);
      if (subs.length < want) subs = [...new Set([...subs, ...pickSubs(bench.filter(i => !subs.includes(i)), null, m.first === team)])].slice(0, want); /* fewer than 5 named: the coach completes the list */
      m.ts[team] = { xi, imp: subs[0], subs };
    }
    say(m, `📋 ${team} have handed in their team sheet.`, "info");
    if (m.ts[m.a] && m.ts[m.b]) applySheets(m, now);
    return true;
  }
  if (k === "bowler") {
    if (team !== inn.bowl) return false;
    const o = v && typeof v === "object" ? v : { b: v }, b = Number(o.b), f = o.f === "auto" ? aiField(m, inn) : (fieldsAllowed(m, inn).includes(o.f) ? o.f : "bal");
    if (eligible(m, inn).includes(b)) { setBowler(m, b, f, now, o.spots, o.auto); return true; }
    if (impBowlers(m, team).includes(b)) {
      const willBat = m.cur === 0;
      const wkCnt = inn.bx.filter(x => P[x][1] === "WK").length;
      const canOut = x => !(P[x][1] === "WK" && wkCnt <= 1 && P[b][1] !== "WK"); /* IPL: the player going out may already have batted, got out or bowled */
      const allValid = inn.bx.filter(canOut);
      const nonBowlPool = allValid.filter(x => !inn.bw[x] && !isBowler(x));
      const unusedPool = allValid.filter(x => !inn.bw[x]);
      const wantId = o.out != null ? Number(o.out) : null;
      const pool = (wantId != null && allValid.includes(wantId)) ? allValid : (nonBowlPool.length ? nonBowlPool : (unusedPool.length ? unusedPool : allValid));
      const out = impactSwap(m, team, b, pool, x => (isBowler(x) ? 200 : 0) + Math.max(willBat ? batSkill(x) : 0, bowlSkill(x)), wantId);
      if (out == null) return false;
      inn.bx = inn.bx.map(x => x === out ? b : x); setBowler(m, b, f, now, o.spots, o.auto); return true;
    }
    return false;
  }
  if (k === "open") {
    if (team !== inn.bat) return false;
    if (v && typeof v === "object" && !Array.isArray(v) && v.imp != null) {
      const inId = Number(v.imp), wantOut = v.out != null ? Number(v.out) : null;
      if (!impBatters(m, team).includes(inId)) return false;
      const willBowl = m.cur === 0;
      const wkCnt = inn.xi.filter(x => P[x][1] === "WK").length;
      const pool = inn.xi.filter(x => !(P[x][1] === "WK" && wkCnt <= 1 && P[inId][1] !== "WK"));
      const out = impactSwap(m, team, inId, pool, x => Math.max(batSkill(x), willBowl ? bowlSkill(x) : 0), wantOut);
      if (out == null) return false;
      inn.xi = inn.xi.map(x => x === out ? inId : x);
      m.dl = now + 15000; m.at = now; m.n++;
      return true;
    }
    if (!Array.isArray(v) || v.length !== 2) return false;
    const [a, b] = v.map(Number);
    if (a === b) return false;
    for (const opId of [a, b]) {
      if (!inn.xi.includes(opId) && impBatters(m, team).includes(opId)) {
        const willBowl = m.cur === 0;
        const wkCnt = inn.xi.filter(x => P[x][1] === "WK").length;
        const pool = inn.xi.filter(x => x !== a && x !== b && !(P[x][1] === "WK" && wkCnt <= 1 && P[opId][1] !== "WK"));
        const out = impactSwap(m, team, opId, pool, x => Math.max(batSkill(x), willBowl ? bowlSkill(x) : 0), null);
        if (out != null) inn.xi = inn.xi.map(x => x === out ? opId : x);
      }
    }
    if (!inn.xi.includes(a) || !inn.xi.includes(b)) return false;
    inn.bt = { [a]: { r: 0, b: 0, f: 0, s: 0, out: "", pos: 1 }, [b]: { r: 0, b: 0, f: 0, s: 0, out: "", pos: 2 } };
    inn.st = a; inn.ns = b; inn.yet = inn.xi.filter(x => x !== a && x !== b);
    say(m, `${nm(a)} and ${nm(b)} walk out to open for ${inn.bat}.`, "info");
    ask(m, "bowler", now, bowlerMs(m, inn)); return true;
  }
  if (k === "bat") {
    const bo = v && typeof v === "object" ? v : { i: v }; v = Number(bo.i); if (team !== inn.bat) return false;
    if (inn.yet.includes(v)) { newBatter(m, v, now); return true; }
    if (impBatters(m, team).includes(v) && inn.yet.length) {
      const willBowl = m.cur === 0;
      const wkCnt = m.xi[team].filter(x => P[x][1] === "WK").length;
      const dismissedPool = Object.keys(inn.bt).map(Number).filter(x => inn.bt[x] && inn.bt[x].out && !(P[x][1] === "WK" && wkCnt <= 1 && P[v][1] !== "WK")); /* IPL: a batter who is already out can be replaced (still max 11 bat) */
      const yetValid = inn.yet.filter(x => !(P[x][1] === "WK" && wkCnt <= 1 && P[v][1] !== "WK"));
      const fullPool = yetValid.concat(dismissedPool.filter(x => !yetValid.includes(x)));
      const wantOut = bo.out != null ? Number(bo.out) : null;
      const out = impactSwap(m, team, v, fullPool.length ? fullPool : inn.yet, x => (willBowl && isFrontlineBowler(x) ? 180 : 0) + Math.max(batSkill(x), willBowl ? bowlSkill(x) : 0), wantOut);
      if (out == null) return false;
      if (inn.yet.includes(out)) {
        inn.yet = inn.yet.filter(x => x !== out);
        inn.xi = inn.xi.map(x => x === out ? v : x);
      } else {
        // Replaced an already-dismissed batter in Innings 1 (so bowlers stay in m.xi[team] for Innings 2); drop the last tailender from batting in Innings 1 so max 11 bat!
        const dropBat = inn.yet.slice().sort((x, y) => batSkill(x) - batSkill(y))[0];
        if (dropBat != null) {
          inn.yet = inn.yet.filter(x => x !== dropBat);
          inn.xi = inn.xi.map(x => x === dropBat ? v : x);
        }
      }
      newBatter(m, v, now); return true;
    }
    return false;
  }
  if (k === "bowl") {
    if (team !== inn.bowl || !v || typeof v !== "object") return false;
    const kinds = isSpin(inn.bow) ? SK_SPIN : SK_PACE; let d = kinds.includes(v.d) ? v.d : kinds[0];
    if (SK_VAR[d]) { inn.vu = inn.vu || {}; const key = inn.bow + ":" + d; if ((inn.vu[key] || 0) >= SK_VAR[d]) d = kinds[0]; else inn.vu[key] = (inn.vu[key] || 0) + 1; }
    doBowl(m, { manual34:manual34&&!v.auto, d, vtype: v.vtype ? String(v.vtype) : d, x: clamp(Number(v.x) || 0, -1.4, 1.4), y: clamp(Number(v.y) || .45, 0, v.auto && (inn.bc || 0) >= 2 ? .56 : 1), auto: !!v.auto, acc: v.acc == null ? clamp(.74 + (bowlSkill(inn.bow) - 80) / 110 + (rnd() - .5) * .14, .4, .96) /* no meter: the bowler's own skill */ : clamp(Number(v.acc) || 0, 0, 1), pp: clamp(Number(v.pp == null ? .5 : v.pp), 0, 1), swd: v.swd === "in" || v.swd === "out" || v.swd === "seam" ? v.swd : null }, now); return true;
  }
  if (k === "hit") {
    if (team !== inn.bat || !v || typeof v !== "object") return false;
    const tshot = typeof v.tshot === "string" ? v.tshot : "";
    let dir = ["off", "straight", "leg", "fine", "third"].includes(v.dir) ? v.dir : "straight", loft = !!v.loft, pw = v.pw != null && isFinite(Number(v.pw)) ? clamp(Number(v.pw), 0, 1) : null, ang = null;
    if (v.ang != null && isFinite(Number(v.ang))) { // shot wheel: exact direction (0 = straight, + = off side) and power 0..1
      ang = ((Number(v.ang) % 360) + 540) % 360 - 180; pw = clamp(Number(v.pw) || 0, 0, 1);
      dir = Math.abs(ang) <= 25 ? "straight" : ang > 0 ? (ang <= 115 ? "off" : "third") : (ang >= -115 ? "leg" : "fine");
      loft = pw > .85 && (Math.abs(ang) <= 115 || tshot === "scoop" || (dir === "fine" && batShots(inn.st).ramp) || (dir === "third" && m.dv && m.dv.y >= .6));
    }
    const allowLoft = loft && (dir !== "fine" && dir !== "third" || tshot === "scoop" || (dir === "fine" && batShots(inn.st).ramp) || (dir === "third" && m.dv && m.dv.y >= .6));
    resolveSkill(m, now, { manual34:manual34&&!v.auto, leave: !!v.leave, ft: v.ft === "f" || v.ft === "b" ? v.ft : null, e: clamp(Number(v.e) || 0, -2000, 2000), dir, loft: allowLoft, pw, wang: ang, auto: !!v.auto, sw: !!v.sw, cc20:contact20(v), miss19:v.miss19===true, mv: clamp(Number(v.mv) || 0, -.5, .5), tshot }); return true;
  }
  if (k === "ball") {
    const parts = String(v).split("@");
    let d0_val = parts[0]; const l0_val = parts[1]; let s0_val = parts[2]; const stc_val = Number(parts[3]) || 0;
    const BAT_MAP = { leave: "def", rot: "neu", def: "def", neu: "agg", agg: "agg", hard: "hard" };
    const weak617 = d0_val === "hard" && !canSix(inn.st); if (weak617) d0_val = "neu";
    if (team === inn.bat && BAT_MAP[d0_val] && !m.ch.bat) {
      const wang_raw = parts[4] != null && parts[4] !== "" ? Number(parts[4]) : NaN;
      const hasWang = isFinite(wang_raw);
      const wang = hasWang ? (((Math.round(wang_raw) % 360) + 360) % 360) : (m.ch.preWang != null ? m.ch.preWang : (inn.lastWang != null ? inn.lastWang : null));
      if(manual34)manualBat34.add(m.ch);
      m.ch.prePwr = d0_val;
      m.ch.preStance = stc_val;
      m.ch.preFoot = footOf(parts[5]);
      if (wang != null) { m.ch.preWang = wang; inn.lastWang = wang; }
      inn.lastPwr = d0_val;
      inn.lastStance = stc_val;
      if (m.tac && !m.ch.bowl) return true; /* pre-saved while waiting for bowler; will lock once bowler bowls */
      m.ch.pwr = d0_val;
      m.ch.foot = m.ch.preFoot || 0;
      if (weak617) m.ch._weak = 1;
      m.ch.tm = { p: "p", g: "g", e: "e", l: "l" }[parts[6]]; /* v602: how well the person timed it in the app (nothing sent = as before) */
      const bDel = m.ch.bowl || "good";
      const rawAx = m.ch.ax != null && isFinite(m.ch.ax) ? m.ch.ax : (m.ch.line === "off" ? 0.25 : m.ch.line === "leg" ? -0.22 : 0);
      const effAx = rawAx - stc_val * 0.85 + arrShift(m, inn.bow, m.ch && m.ch.ay);
      const bLn = effAx > 0.14 ? "off" : effAx < -0.14 ? "leg" : (m.ch.line || "st");
      const spBow = isSpin(inn.bow);
      const ayF = fwAy(m.ch.ay, m.ch.foot, spBow);
      const zTac = (ayF != null && isFinite(ayF)) ? (spBow ? (ayF < 0.16 ? "york" : ayF < 0.30 ? "full" : ayF < 0.46 ? "good" : "short") : lenZone(ayF)) : null;
      let sh = pickRealShot(inn.st, inn.bow, bDel, zTac, bLn, effAx, l0_val, d0_val, s0_val || "", wang);
      if (m.tac && wang != null && (sh === "def" || sh === "leave") && d0_val !== "def" && d0_val !== "leave") sh = wang >= 15 && wang < 156 ? "drive" : wang > 204 || wang < 15 ? "flick" : "sdrive"; // v617: an attacking drag never becomes a block
      m.ch.shot = sh;
      try { m.ch.rawShot = pickRealShot0(inn.st, inn.bow, bDel, zTac, bLn, effAx, l0_val, d0_val, s0_val || "", wang); } catch (e) { m.ch.rawShot = sh; } /* v298: judged on merit — the tidied shot is only for the animation */
      m.ch.wang = wang;
      m.ch.bat = (sh === "def" || sh === "leave") ? "def" : (m.tac ? BAT_MAP[d0_val] : d0_val);
      const wheelSide = wang != null ? (wang >= 15 && wang < 156 ? "off" : (wang > 204 || wang < 15) ? "leg" : "any") : null;
      m.ch.side = wheelSide || (m.tac && (l0_val === "off" || l0_val === "leg") ? l0_val : (SHOT_SIDE[sh] || "any"));
      m.ch.stance = stc_val;
      return true;
    }
    const ALL_BOWL = ["york", "bounce", "good", "slow", "wide", "stock", "flight", "arm", "googly", "pace", "offc", "legc", "wobble", "carrom"];
    if (team === inn.bowl && ALL_BOWL.includes(d0_val) && !m.ch.bowl) {
      let d0g = d0_val, s0g = s0_val, ay_g = parts[4] != null && parts[4] !== "" ? Number(parts[4]) : NaN;
      if (m.tac) { // a bowler can only bowl what is in HIS bag: anything else turns into his stock ball
        const ars = arsenal(inn.bow), spb = isSpin(inn.bow);
        m.ch.noSpecLen = 0; m.ch.slowYork = 0;
        if (!spb) {
          if (d0g === "offc" && !ars.includes("C")) d0g = "pace";
          if (d0g === "legc" && !ars.includes("L")) d0g = "pace";
          if (d0g === "slow" && !ars.includes("S")) d0g = "pace";
          if (s0g === "out" && !ars.includes("O")) s0g = "seam";
          if (s0g === "in" && !ars.includes("I")) s0g = "seam";
          if (isFinite(ay_g)) { if ((ay_g < .18 && !ars.includes("Y")) || (ay_g > .66 && !ars.includes("B"))) m.ch.noSpecLen = 1; }
        } else {
          if ((d0g === "googly" || d0g === "carrom" || d0g === "bounce") && !(d0g === "carrom" ? ars.includes("K") : ars.includes("G"))) d0g = "stock";
          if ((d0g === "arm" || d0g === "slow") && !ars.includes("A")) d0g = "stock";
          if (s0g === "flight" && !ars.includes("F")) s0g = "turnIn";
        }
        parts[0] = d0g; parts[2] = s0g; d0_val = d0g; s0_val = s0g; if (isFinite(ay_g)) parts[4] = String(ay_g);
      }
      const sp = isSpin(inn.bow);
      const bside_raw = parts[5] === "atw" ? "atw" : "otw";
      const ax_raw = parts[3] != null && parts[3] !== "" ? Number(parts[3]) : NaN;
      const ay_raw = parts[4] != null && parts[4] !== "" ? Number(parts[4]) : NaN;
      const hasXY = isFinite(ax_raw) && isFinite(ay_raw);
      let ax = hasXY ? clamp(ax_raw, -1.05, 1.05) : null;
      // Spinners pitch in the realistic spin zone (0.08 full/tossed-up to 0.56 short/back-of-length), never at 0.85 near the bowler's own feet!
      let ay = hasXY ? (sp ? clamp(ay_raw, 0.08, 0.56) : clamp(ay_raw, 0.05, 0.96)) : null;
      // Keep the bowler's exact chosen pitch marker coordinates (ax, ay) 100% locked where they placed it!
      if (!sp && (d0_val === "offc" || d0_val === "legc" || d0_val === "slow") && ay != null && ay < 0.18) {
        /* v361: a slower ball or cutter in the blockhole is a SLOWER YORKER. It is only "non-arsenal" (50% full-toss risk) for a bowler with no yorker;
           a yorker bowler can bowl it, it is just harder to land than his stock yorker (it was flagged "non-arsenal YORKER" for Starc, Bhuvi, Bravo) */
        if (!arsenal(inn.bow).includes("Y")) m.ch.noSpecLen = 1; else m.ch.slowYork = 1;
      }
      const zLen = ay != null ? (sp ? (ay < 0.26 ? "flight" : ay > 0.46 ? "short" : "good") : (ay < 0.18 ? "york" : ay >= 0.58 ? "bounce" : "good")) : null;
      let dPick = d0_val;
      if (sp) {
        if (dPick === "carrom" || dPick === "bounce") dPick = "googly";
        else if (dPick === "good" || dPick === "pace" || dPick === "stock") dPick = (s0_val === "flight" || (ay != null && ay < 0.30)) ? "flight" : "stock";
        else if (dPick === "york" || dPick === "flight") dPick = "flight";
        else if (dPick === "slow" || dPick === "arm" || dPick === "offc" || dPick === "legc") dPick = "arm";
      } else {
        if (dPick === "offc" || dPick === "legc") {
          if (ax != null && Math.abs(ax) > 0.58) dPick = "wide";
          else dPick = (ay != null && ay > 0.50) ? "slow" : "good";
        } else if (dPick === "pace") {
          if (zLen === "york") dPick = "york";
          else if (zLen === "bounce") dPick = "bounce";
          else if (ax != null && Math.abs(ax) > 0.58) dPick = "wide";
          else dPick = "good";
        } else if (dPick === "slow") {
          dPick = "slow";
        } else if (dPick === "stock") dPick = zLen || "good";
        else if (dPick === "flight") dPick = "york";
        else if (dPick === "googly" || dPick === "carrom") dPick = "bounce";
        else if (dPick === "arm") dPick = "slow";
      }
      if(manual34)manualBowl34.add(m.ch);
      m.ch.bowl = dPick;
      m.ch.uiDel = d0_val;
      m.ch.vtype = d0_val;
      m.ch.bside = bside_raw;
      if (ax != null && ay != null) {
        m.ch.ax = +ax.toFixed(3);
        m.ch.ay = +ay.toFixed(3);
      }
      const autoLn = ax != null ? (ax > 0.14 ? "off" : ax < -0.14 ? "leg" : "st") : null;
      m.ch.line = l0_val === "leg" || l0_val === "st" || l0_val === "off" ? l0_val : (autoLn || "off");
      let sw_choice = s0_val || (m.ch.line === "off" ? "out" : "in");
      if (d0_val === "offc") sw_choice = "offc";
      else if (d0_val === "legc") sw_choice = "legc";
      else if (d0_val === "carrom") sw_choice = "turnAway";
      if (!sp && (dPick === "bounce" || d0_val === "slow")) sw_choice = "seam"; // yorkers, bouncers & slower knuckleballs go straight in the air (no banana swing)
      m.ch.sw = sw_choice;
      m.dl = now + (m.bs || 60) * 1000;
      m.ch.bAt = now;
      m.at = now;
      return true;
    }
  }
  return false;
}
function doCall(m, v, now) {
  const coin = rnd() < .5 ? "heads" : "tails", win = v === coin ? m.a : m.b;
  m.toss = { call: v, coin, win };
  say(m, `Toss: ${m.a} called ${v}, it's ${coin}. ${win} won the toss!`, "info");
  ask(m, "dec", now, m.fast ? 12000 : 22000); /* v607: the coin goes up, lands and is shown first (about 9 s), then 13 s to choose */
}
function doDec(m, v, now) {
  if (m.tossHold) return;
  m.toss.dec = v; m.first = v === "bat" ? m.toss.win : (m.toss.win === m.a ? m.b : m.a);
  say(m, `${m.toss.win} chose to ${v} first.`, "info");
  if (!m.fast) { m.tossHold = now + 4200; m.dl = 0; return; } /* v596: everybody sees who won and what he chose before the team sheets open */
  askXi(m, now);
}
function askXi(m, now) {
  /* v293: like the real IPL, both captains hand in their XI and Impact sub AFTER the toss */
  m.tossHold = 0; m.ts = {}; say(m, "📋 Team sheets: both captains name their Playing XI and 5 substitutes now that they know who bats first — the Impact Player must come from those 5.", "info");
  ask(m, "xi", now, m.fast ? 1 : 90000); /* v313: 90 s to hand in the team sheet */
}
function sheetFor(m, team) { /* v310 wrapper: a career match always picks the user's cricketer */
  const t = sheetFor0(m, team);
  if (!m.cr || team !== m.cr.team || !t || !Array.isArray(t.xi)) return t;
  const ci = m.cr.i;
  if (!t.xi.includes(ci)) {
    const role = P[ci][1], wk = t.xi.filter(i => P[i][1] === "WK").length;
    const cand = t.xi.filter(i => !(P[i][1] === "WK" && wk <= 1 && role !== "WK"));
    const same = cand.filter(i => P[i][1] === role || (role === "WK" && P[i][1] === "BAT"));
    const drop = (same.length ? same : cand).slice().sort((a, b) => P[a][3] - P[b][3])[0];
    t.xi = t.xi.map(i => i === drop ? ci : i);
  }
  if (Array.isArray(t.subs)) { t.subs = t.subs.filter(i => i !== ci); t.imp = t.subs[0]; }
  return t;
}
function sheetFor0(m, team) { /* Head Coach post-toss team sheet: adapts XI to pitch (dry/green) + toss (batFirst vs bowlFirst) and names 5 Impact subs */
  const batFirst = m.first === team, xi = (m.xi[team] || []).slice(), bench = (m.bench[team] || []).slice();
  const osCount = xi.filter(isOS).length, wkCount = xi.filter(i => P[i] && P[i][1] === "WK").length;
  const canSwap = (outIdx, inId) => {
    const outId = xi[outIdx];
    if (!P[outId] || !P[inId]) return false;
    if (P[outId][1] === "WK" && wkCount <= 1 && P[inId][1] !== "WK") return false;
    if (isOS(inId) && !isOS(outId) && osCount >= 4) return false;
    return true;
  };
  /* Pitch-aware tactical swap by Head Coach: extra spinner on dry track, extra seamer on green track */
  if (m.pitch === "dry" || m.pitch === "slow") {
    const bSpin = bench.filter(i => isSpin(i) && bowlSkill(i) >= 80).sort((a, b) => bowlSkill(b) - bowlSkill(a))[0];
    const paceIdxs = xi.map((id, idx) => ({ id, idx })).filter(o => P[o.id] && P[o.id][1] === "BOWL" && !isSpin(o.id));
    if (bSpin != null && paceIdxs.length >= 3) {
      paceIdxs.sort((a, b) => bowlSkill(a.id) - bowlSkill(b.id));
      const worstPace = paceIdxs[0];
      if (canSwap(worstPace.idx, bSpin) && bowlSkill(bSpin) + 3 >= bowlSkill(worstPace.id)) {
        bench.splice(bench.indexOf(bSpin), 1, worstPace.id);
        xi[worstPace.idx] = bSpin;
      }
    }
  } else if (m.pitch === "green" || m.pitch === "red") {
    const bPace = bench.filter(i => !isSpin(i) && (P[i][1] === "BOWL" || P[i][1] === "AR") && bowlSkill(i) >= 80).sort((a, b) => bowlSkill(b) - bowlSkill(a))[0];
    const spinIdxs = xi.map((id, idx) => ({ id, idx })).filter(o => P[o.id] && P[o.id][1] === "BOWL" && isSpin(o.id));
    if (bPace != null && spinIdxs.length >= 2) {
      spinIdxs.sort((a, b) => bowlSkill(a.id) - bowlSkill(b.id));
      const worstSpin = spinIdxs[0];
      if (canSwap(worstSpin.idx, bPace) && bowlSkill(bPace) + 3 >= bowlSkill(worstSpin.id)) {
        bench.splice(bench.indexOf(bPace), 1, worstSpin.id);
        xi[worstSpin.idx] = bPace;
      }
    }
  }
  const pitchBonus = i => ((m.pitch === "dry" || m.pitch === "slow") && isSpin(i)) ? 3.5 : ((m.pitch === "green" || m.pitch === "red") && !isSpin(i) && (P[i][1] === "BOWL" || P[i][1] === "AR")) ? 3.0 : 0;
  const val = i => (batFirst ? bowlSkill(i) + pitchBonus(i) : batSkill(i));
  const ok = bench.filter(i => !isOS(i) || xi.filter(isOS).length < 4);
  const imp = (ok.length ? ok : bench).slice().sort((x, y) => val(y) - val(x))[0];
  return { xi, imp, subs: pickSubs(bench, imp, batFirst) };
}
function pickSubs(bench, first, batFirst) { /* 5 named substitutes: 3 suited to the job (bowlers when batting first, batters when chasing) + 2 cover for the other job */
  const a = i => batFirst ? bowlSkill(i) : batSkill(i), b = i => batFirst ? batSkill(i) : bowlSkill(i), out = [];
  if (first != null && bench.includes(first)) out.push(first);
  for (const i of bench.slice().sort((x, y) => a(y) - a(x))) { if (out.length >= 3) break; if (!out.includes(i)) out.push(i); }
  for (const i of bench.slice().sort((x, y) => b(y) - b(x))) { if (out.length >= 5) break; if (!out.includes(i)) out.push(i); }
  return out.slice(0, 5);
}
function applySheets(m, now) {
  for (const team of [m.a, m.b]) {
    const sh = m.ts[team] || sheetFor(m, team), sq = [...new Set([...(m.xi[team] || []), ...(m.bench[team] || [])])];
    m.xi[team] = sh.xi.slice();
    const bench = sq.filter(i => !sh.xi.includes(i));
    const subs = (sh.subs || []).filter(i => bench.includes(i)).slice(0, 5), lead = sh.imp != null && bench.includes(sh.imp) ? [sh.imp] : [];
    const first = [...new Set([...lead, ...subs])];
    m.bench[team] = [...first, ...bench.filter(i => !first.includes(i))];
    m.subs = m.subs || {}; m.subs[team] = first.length ? [...new Set([...first, ...pickSubs(bench.filter(i => !first.includes(i)), null, m.first === team)])].slice(0, 5) : pickSubs(bench, null, m.first === team);
  }
  m.ts = null;
  startInnings(m, 0, now);
}
function setBowler(m, v, f, now, spots, isAuto) {
  { const I0 = cur(m); if (I0 && m.dew && m.cur === 1 && !I0.bchg && I0.B >= (TB(m, I0) || 120) * .5) { I0.bchg = 1; say(m, `🔄 Ball change! Under the IPL dew rule ${I0.bowl} get a drier ball for the second half of the chase — the spinners can grip it again.`, "info"); } }
  const inn = cur(m), prevFld = inn.fld;
  (inn.lo = inn.lo || [])[Math.floor(inn.B / 6)] = v; inn.bow = v; inn.bc = 0; inn.fld = f || inn.fld || "bal";
  const isAiBowl = !!(isAuto || (m.aiT && m.aiT[inn.bowl]));
  if (m.tac || m.sk) {
    const ph = phaseOf(m, inn);
    if (spots && !spotsLegal(spots, ph)) inn.spots = spots.slice();
    else if (isAiBowl || !inn.spots || (f && f !== prevFld) || spotsLegal(inn.spots, ph)) inn.spots = presetSpots(inn.fld, ph);
    inn.fld = fldOfSpots(inn.spots);
  }
  if (!inn.bw[v]) inn.bw[v] = { b: 0, r: 0, w: 0, o: Object.keys(inn.bw).length + 1 };
  if (isAiBowl && !spots && (m.tac || m.sk)) {
    const isBenchDefault = !!(m.bth && m.bth[inn.bowl] && m.bth[inn.bowl].v3 === 0 && !m.aiT);
    if (!isBenchDefault) {
      aiTweakField(m, inn);
      inn.fld = fldOfSpots(inn.spots);
    }
  }
  inn.en = inn.en || {}; for (const b in inn.en) if (+b !== v) inn.en[b] = Math.min(1, inn.en[b] + .3); energy(inn, v); // rested bowlers recover
  inn.ov = []; say(m, `${nm(v)} to bowl${inn.B ? "" : " the first over"} with ${inn.fld === "att" || inn.fld === "ring" ? "an" : "a"} ${FNAME[inn.fld]}.`, "info");
  if (!m.nets) for (const b of [inn.st, inn.ns]) { if (b == null) continue; const d = REAL_DUEL[b + "_" + v]; if (d && d[0] >= 12 && d[2] >= 2 && !(inn.duSaid && inn.duSaid[b + "_" + v])) { (inn.duSaid = inn.duSaid || {})[b + "_" + v] = 1; say(m, `⚔️ ${nm(v)} vs ${nm(b)}: he got him ${d[2]} times in the IPL (${d[1]} runs from ${d[0]} balls).`, "info"); break; } } /* v370 */
  nextBall(m, now, true);
}
function newBatter(m, v, now) {
  const inn = cur(m); inn.yet = inn.yet.filter(x => x !== v); inn.bt[v] = { r: 0, b: 0, f: 0, s: 0, out: "", pos: Object.keys(inn.bt).length + 1 };
  if (inn.st == null) inn.st = v; else inn.ns = v;
  inn.wp = false; say(m, `${nm(v)} walks in.`, "info");
  { const o = inn.st === v ? inn.ns : inn.st; if (!m.nets && o != null && P[o]) { const pr = PAIR[pairKey(v, o)]; if (pr && pr[0] >= 120) say(m, `🤝 ${nm(v)} and ${nm(o)} know each other's running: ${pr[1]} runs together off ${pr[0]} balls.`, "info"); } } /* v372 chemistry */
  afterBall(m, now);
}

const TXT_S = { short: "was waiting for the short one", spin: "loves facing spin", pace: "loves the pace on the ball", wide: "feasts on width", york: "digs out yorkers like nobody else", slow: "picked the slower one early" };
const TXT_W = { short: "never liked the short ball", spin: "has always struggled against spin", pace: "the new ball did him again", wide: "chased the wide one again", york: "can't handle the yorker", slow: "was fooled by the change of pace" };
function becauseW(m, why, bat, bowl, how) {
  if (how === "runout") return chase(m) ? " — the pressure of the chase told." : "";
  if (why.includes("F:trap") && how === "caught") return " — walked straight into the hook trap!";
  const w = why.find(x => x.startsWith("W:")); if (w) return ` — ${last(bat)} ${TXT_W[w.slice(2)]}.`;
  if (why.includes("SP")) return ` — that's ${last(bowl)}'s trademark ball.`;
  if (why.includes("SW")) return " — the new ball was hooping around.";
  if (why.includes("P:dry")) return " — it gripped and turned on this dry pitch.";
  if (why.includes("P:green")) return " — extra bounce off this green pitch.";
  if (why.includes("R:out")) return ` — ${last(bat)} looked out of place in that position.`;
  if (why.includes("N")) return " — gone before he could settle.";
  if (why.includes("PR")) return " — the dot balls built the pressure.";
  return "";
}
function becauseB(why, bat, bowl) {
  const s = why.find(x => x.startsWith("S:")); if (s) return ` ${last(bat)} ${TXT_S[s.slice(2)]}.`;
  if (why.includes("P:dew") && rnd() < 0.28) return pick([" The wet ball is skidding nicely onto the bat.", " Dew is making it tough for the spinner to grip.", " The wet ball is slipping out of the spinner's hand."]);
  if (why.includes("P:flat") && rnd() < 0.28) return pick([" Nothing in this pitch for the bowlers.", " True bounce on this flat deck."]);
  return "";
}
/* ---------- umpires and DRS ----------
   On an LBW or caught-behind shout the on-field umpire can get it wrong (about 1 in 10). Only in matches with a person playing.
   The side that loses the decision can review (2 per innings): ball tracking / UltraEdge shows the truth. A wrong decision is overturned
   and the review kept; a right one stands and the review is lost; a marginal LBW given not out is "umpire's call" (stands, review kept). */
const UMP_ERR = .10;
function umpire(m, inn, res, bat, bowl, now) {
  if (!m.aiT || (m.aiT[m.a] && m.aiT[m.b]) || m.fast || m.so || !m.ch) return;
  const ax = m.ch.ax != null && isFinite(m.ch.ax) ? +m.ch.ax : 0, ay = m.ch.ay != null && isFinite(m.ch.ay) ? +m.ch.ay : .4;
  let truth, how;
  if (res.w && (res.hk === "lbw" || res.hk === "cb")) { truth = "out"; how = res.hk; }
  else if (!res.w && !res.x && !res.r && res.kp && Math.abs(ax) <= .24 && ay < .62 && rnd() < .35) { truth = "notout"; how = Math.abs(ax) <= .2 ? "lbw" : "cb"; }
  else return;
  const marginal = how === "lbw" && Math.abs(ax) > .15;
  const given = rnd() < (marginal ? UMP_ERR * 1.6 : UMP_ERR) ? (truth === "out" ? "notout" : "out") : truth;
  res.ap = 1; res.drs = how;
  if (given !== (res.w ? "out" : "notout")) setOut(m, inn, res, bat, bowl, given === "out", how);
  inn.rvs = inn.rvs || { [inn.bat]: 2, [inn.bowl]: 2 };
  const side = given === "out" ? inn.bat : inn.bowl; /* who can ask for a review */
  if (!(inn.rvs[side] > 0)) { res.ump = { d: given, side, none: 1 }; return; }
  res.ump = { d: given, side };
  m.rvq = { side, truth, given, how, bat, bowl, marg: marginal ? 1 : 0, n: inn.B, until: now + 18000 }; // v601: the 3D umpire needs time to answer first
  if (m.aiT[side]) { /* the computer's captain: usually right about its own howlers, sometimes gambles */
    const wrong = given !== truth, go = wrong ? rnd() < .75 : rnd() < .12;
    if (go) review(m, side, now, true); else m.rvq = null;
  } else res.rvq = side;
}
function setOut(m, inn, res, bat, bowl, out, how) {
  const W = inn.bw[bowl], B = inn.bt[bat]; if (!W || !B) return;
  if (out && !res.w) {
    const wk = inn.bx.find(i => P[i][1] === "WK") || bowl, ht = how === "lbw" ? `lbw b ${last(bowl)}` : `c ${last(wk)} b ${last(bowl)}`;
    W.w++; inn.W++; B.out = ht; inn.ov[inn.ov.length - 1] = "W"; inn.fow.push(`${inn.R}-${inn.W} (${last(bat)}, ${Math.floor(inn.B / 6)}.${inn.B % 6})`);
    inn.st = null; inn.wp = true; Object.assign(res, { w: 1, r: 0, how: ht, hk: how });
  } else if (!out && res.w) {
    W.w = Math.max(0, W.w - 1); inn.W = Math.max(0, inn.W - 1); B.out = ""; inn.ov[inn.ov.length - 1] = "•"; inn.fow.pop();
    inn.st = bat; inn.wp = false; res.w = 0; res.r = 0; delete res.how; delete res.hk; res.kp = res.kp || 1; res.ang = 3;
  }
}
/* v601: a person batting may call for one more run while the ball is in the field. The state carries the chance, the app shows the button. */
function offerRun(m, inn, res, bat, bowl) {
  m.rnq = null; if (!m.aiT || m.aiT[inn.bat] || m.fast || m.so || m.nets || m.fc || res.w || res.x || res.ms || (res.r !== 1 && res.r !== 2) || inn.ns == null || inn.st == null) return;
  const legs = ((STY(bat).rt || 55) + (STY(inn.st === bat ? inn.ns : inn.st).rt || 55)) / 2, p = clamp(.52 + rnd() * .42 + (legs - 60) * .004 - (res.r === 2 ? .16 : 0), .30, .95);
  m.rnq = { side: inn.bat, n: inn.B, p: +p.toFixed(2), bat, bowl }; res.rnq = inn.bat; res.rp = m.rnq.p;
}
function runMore(m, side, now) {
  const q = m.rnq, inn = cur(m), L = m.last; if (!q || !inn || !L || q.side !== side || inn.B !== q.n || m.need !== "pause" || L.w || L.x || now > m.dl) return false;
  m.rnq = null; delete L.rnq; const B = inn.bt[q.bat], W = inn.bw[q.bowl]; if (!B || !W || inn.st == null || inn.ns == null) return false; const r = L.r;
  if (rnd() < q.p) {
    inn.R++; B.r++; W.r++; inn.ov[inn.ov.length - 1] = String(r + 1); [inn.st, inn.ns] = [inn.ns, inn.st]; L.r = r + 1; L.rn = { ok: 1 };
    say(m, `🏃 ${last(q.bat)} calls for another and they make it! ${r + 1} runs.`, "");
    if ((B.r === 50 || B.r === 100)) { L.ms = B.r; L.msn = last(q.bat); L.msr = B.r; say(m, B.r === 100 ? `💯 HUNDRED! ${nm(q.bat)} raises the bat — ${B.r} off ${B.b}!` : `🏏 FIFTY! ${nm(q.bat)} raises the bat — ${B.r} off ${B.b}.`, "b"); }
    m.dl = Math.max(m.dl, now + 5500);
  } else {
    const f = pick(inn.bx.filter(i => i !== q.bowl)) || q.bowl, ht = `run out (${last(f)})`; if (inn.st === q.bat) inn.st = null; else { inn.ns = inn.st; inn.st = null; }
    inn.W++; B.out = ht; inn.ov[inn.ov.length - 1] = r + "+W"; inn.fow.push(`${inn.R}-${inn.W} (${last(q.bat)}, ${Math.floor(inn.B / 6)}.${inn.B % 6})`); inn.wp = true; inn.hw = 0; Object.assign(L, { w: 1, how: ht, hk: "runout", rn: { ok: 0 } });
    say(m, `🏃 They chance one more... OUT! ${nm(q.bat)} ${ht} ${B.r} (${B.b}).`, "w"); m.dl = Math.max(m.dl, now + 9500);
  }
  return true;
}
/* "no review, play on": the wait ends at once */
function noReview(m, side, now) { const q = m.rvq; if (!q || q.side !== side || m.need !== "pause") return false; m.rvq = null; if (m.last) delete m.last.rvq; m.dl = Math.min(m.dl, now + (m.last && m.last.w ? 5200 : 1500)); return true; }
/* a review: the side that lost the decision asks for DRS */
function review(m, side, now, ai) {
  const q = m.rvq, inn = cur(m); if (!q || !inn || q.side !== side || inn.B !== q.n) return false;
  if (!ai && (m.need !== "pause" || now > q.until)) return false;
  m.rvq = null; inn.rvs = inn.rvs || { [inn.bat]: 2, [inn.bowl]: 2 };
  const tgt = ai ? m._pendRes : m.last;
  let r;
  if (q.how === "lbw" && q.marg && q.truth !== q.given && q.given === "notout") r = "uc"; /* umpire's call: stays, review kept */
  else if (q.truth !== q.given) r = "ov"; else r = "st";
  if (r === "st") inn.rvs[side] = Math.max(0, inn.rvs[side] - 1);
  if (r === "ov" && tgt) setOut(m, inn, tgt, q.bat, q.bowl, q.truth === "out", q.how);
  const msg = r === "ov" ? `📺 DRS (${side}): ${q.how === "lbw" ? "ball tracking" : "UltraEdge"} shows the umpire got it wrong — decision OVERTURNED, ${q.truth === "out" ? "OUT!" : "NOT OUT!"} Review kept.`
    : r === "uc" ? `📺 DRS (${side}): umpire's call — the decision stays NOT OUT. Review kept.`
    : `📺 DRS (${side}): the decision stands — ${q.given === "out" ? "OUT" : "NOT OUT"}. ${side} lose a review (${inn.rvs[side]} left).`;
  say(m, msg, r === "ov" && q.truth === "out" ? "w" : "info");
  if (tgt) { tgt.rvr = { side, r, d: r === "ov" ? q.truth : q.given, how: q.how, left: inn.rvs[side] }; delete tgt.rvq; }
  if (!ai) m.dl = Math.max(m.dl, now + (m.introW ? 14500 : 3800));
  return true;
}
/* ---------- v615: a real ball path for the balls a person bats ----------
   Timing gives the speed and the height off the bat. The ball then flies and rolls, and every fielder runs to it from where he stands.
   Runs, fours, sixes and catches come from that. The ratings, the length and the choice of shot still count: they come in through 'ease'. */
const PH615 = { grav: 9.81, drag: .0068, ring: 27.4 };
const g615 = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73; // about -2.5 .. 2.5, mostly small
function men615(inn, R) {
  const F = spotsToF(inn.spots, inn.fld), fa = fieldSubAvg(inn), run = clamp(6.1 + (fa.agi - 72) * .035, 5.2, 7.3), out = [];
  for (const [a, k] of F) {
    const t = a * Math.PI / 180, dx = Math.sin(t), dz = -Math.cos(t), b = -20 * dz, edge = (Math.sqrt(b * b - 4 * (100 - R * R)) - b) / 2; // the pitch centre is 10 m in front of the striker
    let d;
    if (k >= .75) d = edge - 4.5; else if (Math.abs(a) < 32 && k < .75) d = 15; else { let lo = 3, hi = 60; for (let i = 0; i < 18; i++) { const c = (lo + hi) / 2, x = dx * c, z = dz * c, q = clamp(z, 1, 19); if (Math.hypot(x, z - q) < PH615.ring - .6) lo = c; else hi = c; } d = lo; }
    out.push({ x: dx * d, z: dz * d, v: run, re: k >= .75 ? .42 : .30, deep: k >= .75, a });
  }
  out.push({ x: .8, z: 17, v: run * .8, re: .75, bow: 1, a: 180 }); return out;
}
/** speed (m/s), up (degrees), wang (0 fine, 90 point, 180 straight, 270 square leg) */
function path615(speed, up, wang, R, men) {
  const t = wang * Math.PI / 180, dx = Math.sin(t), dz = -Math.cos(t), e = up * Math.PI / 180; let vh = speed * Math.cos(e), vy = speed * Math.sin(e), air = up > 6, first = air, h = air ? .8 : 0, d = 0, T = 0, top = h; const dt = .03, near = men.map(() => 9e9);
  while (T < 14) {
    T += dt;
    if (air) { const v = Math.hypot(vh, vy); vh -= PH615.drag * v * vh * dt; vy -= (PH615.grav + PH615.drag * v * vy) * dt; h += vy * dt; top = Math.max(top, h); if (h <= 0) { h = 0; first = false; vh *= up > 20 ? .55 : .82; vy = -vy * .35; if (vy < 1.2) air = false; } }
    else { vh -= (1.7 + .0048 * vh * vh) * dt; if (vh <= .3) { vh = 0; } }
    d += Math.max(0, vh) * dt; const x = dx * d, z = dz * d;
    if (Math.hypot(x, z - 10) >= R) return { o: first && h > .4 ? "6" : "4", T, d };
    for (let i = 0; i < men.length; i++) {
      const f = men[i], gap = Math.hypot(f.x - x, f.z - z), can = Math.max(0, T - f.re - (first && up > 6 ? .25 : 0)) * f.v * (first && up > 6 ? PH615K.judge : 1), dive = first && h > .15 ? 1.1 : 1.3; if (gap > can + dive || h > (f.deep ? 2.5 : 2.3) || f.gone) continue;
      const hard = clamp((gap - can) / dive, 0, 1), rush = Math.max(0, vh - 17); // at full stretch, and how hard it comes
      if (first && up > 6) { f.gone = 1; const c = clamp(.97 - hard * .42 - rush * .014 - (f.bow ? .18 : 0), .15, .97); if (rnd() < c) return { o: "w", T, d, f, a: wang }; const back = { x, z, T: T + 1.1, f, drop: 1 }; return finish615(back); }
      const s = clamp(1.02 - hard * .38 - rush * .021 - (f.bow ? .2 : 0), .12, .99); if (rnd() < s) return finish615({ x, z, T, f }); f.gone = 1; vh *= .72; break; // it beats him, a little slower
    }
    if (vh === 0 && !air && T > 9) return finish615({ x, z, T: T + .5, f: men[0] });
  }
  return { o: "1", T, d };
}
function finish615(p) { // he throws to the nearer end; the batters run for as long as there is time
  const far = Math.min(Math.hypot(p.x, p.z), Math.hypot(p.x, p.z - 20)), all = p.T + (p.f && p.f.deep ? 1.0 : .8) + far / 27, n = all >= 9.7 ? 3 : all >= 6.75 ? 2 : all >= 3.35 ? 1 : 0;
  return { o: n ? String(n) : "d", T: p.T, d: Math.hypot(p.x, p.z), f: p.f, drop: p.drop, left: all };
}
function lineFirst615(m, inn, bat, bowl, eff) { // an off-side drive or cut at a ball on the legs cannot be played: this is the one time the direction changes, and it is settled before the ball is hit
  const sp = isSpin(bowl), ln = m.ch.line === "leg" ? "leg" : m.ch.line === "st" ? "st" : "off", raw = m.ch.ax != null && isFinite(m.ch.ax) ? m.ch.ax : (ln === "leg" ? -.22 : ln === "off" ? .24 : 0), ax = raw - (Number(m.ch.stance) || 0) * .85 + arrShift(m, bowl, m.ch.ay);
  const leg = ax < -.05 || (ln === "leg" && ax < .05), yk = !sp && (eff === "york" || (eff !== "full" && m.ch.ay != null && m.ch.ay < .18));
  if (!(leg || (yk && ax < .08)) || !["drive", "cut", "late_cut", "upper_cut"].includes(m.ch.shot) || !(m.ch.wang < 162)) return;
  m.ch.wang = yk && !leg ? 172 + Math.round(rnd() * 18) : 214 + Math.round(rnd() * 32); m.ch.wAim = m.ch.wang; m.ch.wErr = 0; m.ch._turned = 1;
}
/** one short, true line on why the ball did what it did */
function why615(m, h, r, w, how) {
  const tm = m.ch.tm, T = tm === "p" ? "Perfect timing" : tm === "e" ? "Too early" : tm === "l" ? "Too late" : tm === "g" ? "Good timing" : "", bad = tm === "e" || tm === "l", near = () => { const f = h.f; return f ? (f.bow ? "the bowler" : posName((f.a + 360) % 360, f.deep)) : "the fielder"; };
  if (h.drop) return ""; if (m.ch._weak && !h.miss && r < 4 && !w) return `${last(m.inn[m.cur].st != null ? m.inn[m.cur].st : 0)} is no big hitter, so it stayed on the ground.`; if (m.ch._turned) return "That line was on the legs, so it had to go leg side."; if (m.ch._off620 && !h.miss && r < 6) return "That ball could not be hit where he aimed."; if (m.ch._rep620 >= 2 && r < 4) return "Same shot again, and they were waiting for it.";
  if (h.miss) return w && (how === "caught" || how === "cb") ? `${bad ? T + ", and" : "Good ball, and"} it took the edge.` : bad ? `${T}, no bat on it.` : w ? "The ball beat the bat." : "Beaten by a good ball.";
  if (w) return how === "caught" ? (bad ? `${T}, so it went up in the air.` : `${T ? T + ", but" : "Hit"} straight to ${near()}.`) : "";
  if (r >= 6) return T && !bad ? `${T}, all the way.` : "Just enough on it."; if (r === 4) return T && !bad ? `${T}, through the gap.` : "Not timed, but it found the gap.";
  if (!r) return bad ? `${T}, no power in it.` : `${T ? T + ", but" : "Hit"} straight to the fielder.`; return bad ? `${T}, so it lost its power.` : T ? `${T}, but a fielder cuts it off.` : "";
}
/* v620: where each shot can really go (0 behind the keeper, 90 point, 180 straight, 270 square leg). Aimed outside that, it goes to the nearest place the shot can reach */
const DIR620 = { drive: [92, 168], sdrive: [145, 210], off_drive: [135, 185], on_drive: [175, 232], inside_out: [92, 165], loft: [125, 240], charge: [125, 245], punch: [80, 220], flick: [212, 335], midwicket: [212, 300], leg_glance: [300, 352], pull: [218, 330], hook: [235, 345], sweep: [235, 345], slog_sweep: [205, 315], heli: [190, 300], cut: [50, 122], late_cut: [8, 66], upper_cut: [12, 112], rsweep: [20, 110], ramp: [325, 395], scoop: [325, 395] };
function dir620(m, inn) {
  const r = DIR620[m.ch.shot]; if (!r || m.ch.wang == null || m.ch._turned) return; let w = ((Number(m.ch.wang) % 360) + 360) % 360; if (r[1] > 360 && w < 180) w += 360;
  if (w >= r[0] - 6 && w <= r[1] + 6) return; const ad = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180), low = ad(w, r[0]) < ad(w, r[1]), by = Math.min(ad(w, r[0]), ad(w, r[1]));
  w = low ? r[0] + rnd() * 10 : r[1] - rnd() * 10; m.ch.wang = Math.round(w) % 360; m.ch.wAim = m.ch.wang; m.ch.wErr = 0; if (by > 20) m.ch._off620 = 1;
}
/* v620: how hard each shot can be hit (a full straight hit = 1). A glance or a late cut only guides the ball, so it never carries like a straight six */
const POW620 = { loft: 1, charge: 1, heli: 1, pull: 1, slog_sweep: .97, hook: .95, inside_out: .95, sdrive: .97, on_drive: .96, off_drive: .96, drive: .95, flick: .92, midwicket: .96, punch: .88, upper_cut: .84, cut: .87, sweep: .86, rsweep: .80, ramp: .80, scoop: .80, leg_glance: .72, late_cut: .66 };
const FIT620 = { 2: 1, 1: .97, 0: .89, "-1": .78 };
/* how far behind the wicket: full power in front of square, a deflection right behind the keeper */
const back620 = w => { const a = Math.abs(((w % 360) + 540) % 360 - 180); return a >= 95 ? 1 : .62 + .38 * Math.max(0, a - 12) / 83; };
/* the same aim again and again in the last 6 balls: the bowler and the captain are waiting for it */
function same620(inn, w, bat) { const H = (inn.aimH || []).slice(0, -1).filter(x => inn.B - x[0] <= 7).slice(-6); let n = 0; for (const x of H) if (Math.abs(((w - x[1]) % 360 + 540) % 360 - 180) <= 20) n += x[3] === bat ? 1 : .6; return Math.max(0, n - 1); }
function ball615(m, inn, bat, probs) {
  const tm = m.ch.tm || "g", hard = m.ch.pwr === "hard", soft = m.ch.pwr === "rot"; let tot = 0; for (const k in probs) tot += probs[k];
  const E = (probs[1] + 2 * probs[2] + 3 * (probs[3] || 0) + 4 * probs[4] + 6 * (probs[6] || 0)) / Math.max(1e-6, tot), W = probs.w / Math.max(1e-6, tot), ease = clamp((E - W * 5) / (hard ? 1.75 : 1.35), -.4, 1.6); // how good this shot, against this ball, by this man, is
  const aim0 = inn.aimH && inn.aimH.length ? inn.aimH[inn.aimH.length - 1][1] : null, fit = m.ch._turned || m.ch._off620 ? Math.min(0, m.ch._fit != null ? m.ch._fit : 0) : m.ch._fit != null ? m.ch._fit : 1, rep = aim0 != null ? Math.min(4, same620(inn, aim0, bat)) : 0, risk = (fit >= 2 ? 1 : fit === 1 ? 1.05 : fit === 0 ? 1.45 : 2.2) * (1 + rep * .15); m.ch._rep620 = rep;
  const beat = clamp(W * (hard ? .42 : .62) * ({ p: .25, g: .85, e: 1.5, l: 1.5 })[tm] * risk, 0, .3); if (rnd() < beat) return { o: "w", miss: 1 };
  const air = clamp((.17 - ease * .09) * ({ p: .25, g: .8, e: 2, l: 2 })[tm] * risk, 0, .5); if (rnd() < air) return { o: "d", miss: 1 }; // beaten, no harm
  const w0620 = m.ch.wang != null ? Number(m.ch.wang) : 180, K = PH615K, q = ({ p: 1, g: K.g, e: K.b, l: K.b })[tm], lvl = ({ easy: 1.03, hard: .982, legend: .965 })[m.lvl] || 1, spread = ({ p: .045, g: .065, e: .11, l: .11 })[tm];
  const speed = (hard ? K.hard * (POW620[m.ch.shot] || .95) * back620(w0620) : (soft ? K.rot : K.neu) * (.3 + .7 * back620(w0620))) * (q + g615() * spread) * (1 + (ease - .8) * (hard ? K.eh : K.en)) * lvl * (hard ? clamp(1 + (ATT(bat).pw - 78) * .0022, .86, 1.05) : 1) * (hard ? 1 : .6 + .4 * (POW620[m.ch.shot] || .95)) * FIT620[fit] * (1 - rep * .025);
  let up = hard ? (m.ch.shot === "late_cut" || m.ch.shot === "leg_glance" ? 4 : 31) + g615() * (({ p: 2, g: 6, e: 13, l: 13 })[tm] + rep * 2 + (fit < 1 ? 5 : 0)) : 1 + Math.max(0, g615() * ({ p: .8, g: 3.2, e: 6.5, l: 6.5 })[tm] - 1.5); if (hard && (tm === "e" || tm === "l")) up = clamp(up + (rnd() < .6 ? 16 : -14), 4, 74);
  let w = m.ch.wang != null ? Number(m.ch.wang) : 180; const drift = tm === "e" ? 1 : tm === "l" ? -1 : 0; if (drift) { const by = 5 + rnd() * 11, w0 = w; w = (w + drift * by + 360) % 360; if (w0 >= 20 && w0 <= 165) w = clamp(w, 15, 172); else if (w0 >= 195 && w0 <= 340) w = clamp(w, 188, 345); m.ch.wang = Math.round(w); if (m.ch.wAim != null) m.ch.wErr = ((Math.round(w) - m.ch.wAim + 540) % 360) - 180; } // early goes to the leg side, late to the off side
  const R = m.venue && m.venue.r > 50 ? m.venue.r : 68, men = men615(inn, R); if (rep > 0) for (const f of men) if (Math.abs(((f.a - w) % 360 + 540) % 360 - 180) <= 50) { f.re -= rep * .15; f.v *= 1 + rep * .03; } /* they are waiting for that shot */ const out = path615(speed, up, w, R, men);
  out.sp = speed; out.up = up; if (out.o === "6" && !canSix(bat)) out.o = "4"; return out;
}
const PH615K = { hard: 37.4, neu: 31.8, rot: 17, g: .972, b: .82, judge: .38, eh: .12, en: .16 }; if (process.env.PH615) Object.assign(PH615K, JSON.parse(process.env.PH615));

function resolveBall(m, now) {
  try { nbRec(m, cur(m)); } catch (e) { }
  const inn = cur(m);
  if (!inn) return false;
  if (inn.st == null) {
    if (inn.ns != null && P[inn.ns]) {
      inn.st = inn.ns;
      inn.ns = inn.yet && inn.yet.length ? inn.yet.shift() : null;
    } else if (inn.yet && inn.yet.length) {
      inn.st = inn.yet.shift();
    }
  }
  if (inn.st != null && !inn.bt[inn.st]) {
    inn.bt[inn.st] = { r: 0, b: 0, f: 0, s: 0, out: "", pos: Object.keys(inn.bt).length + 1 };
  }
  if (m.tac && !m.ch.autoBat && m.ch.wang == null && (m.ch.preWang != null || inn.lastWang != null)) {
    const w0 = m.ch.preWang != null ? m.ch.preWang : inn.lastWang;
    let p0 = m.ch.pwr || m.ch.prePwr || inn.lastPwr || "neu"; if (p0 === "hard" && !canSix(inn.st)) p0 = "neu";
    const s0 = m.ch.stance != null ? m.ch.stance : (m.ch.preStance != null ? m.ch.preStance : (inn.lastStance || 0));
    if (m.ch.foot == null) m.ch.foot = m.ch.preFoot || 0;
    const bDel0 = m.ch.bowl || "good";
    const rawAx0 = m.ch.ax != null && isFinite(m.ch.ax) ? m.ch.ax : (m.ch.line === "off" ? 0.25 : m.ch.line === "leg" ? -0.22 : 0);
    const effAx0 = rawAx0 - s0 * 0.85 + arrShift(m, inn.bow, m.ch && m.ch.ay);
    const bLn0 = effAx0 > 0.14 ? "off" : effAx0 < -0.14 ? "leg" : (m.ch.line || "st");
    const spBow0 = isSpin(inn.bow);
    const ayF0 = fwAy(m.ch.ay, m.ch.foot, spBow0);
    const zTac0 = (ayF0 != null && isFinite(ayF0)) ? (spBow0 ? (ayF0 < 0.16 ? "york" : ayF0 < 0.30 ? "full" : ayF0 < 0.46 ? "good" : "short") : lenZone(ayF0)) : null;
    const sh0 = pickRealShot(inn.st, inn.bow, bDel0, zTac0, bLn0, effAx0, "any", p0, "", w0);
    m.ch.wang = w0;
    m.ch.pwr = p0;
    m.ch.stance = s0;
    m.ch.shot = sh0;
    m.ch.bat = (sh0 === "def" || sh0 === "leave") ? "def" : ({ rot: "neu", def: "def", leave: "def", neu: "agg", agg: "agg", hard: "hard" }[p0] || "agg");
    m.ch.side = w0 >= 15 && w0 < 156 ? "off" : (w0 > 204 || w0 < 15) ? "leg" : "any";
  }
  if (m.tac && m.ch.foot && !(m.ch.tm && !m.ch.autoBat) && !m.ch._fwDone && m.ch.ay != null && isFinite(m.ch.ay) && inn.bow != null && P[inn.bow] && inn.st != null && m.ch.pwr !== "leave") {
    /* v363: commit your feet early and a good bowler can see it coming: down the track gets dragged shorter and wider, an early press forward
       gets the short one, hanging back gets it pitched right up. The better the bowler, the more often he spots it */
    m.ch._fwDone = 1; const spR = isSpin(inn.bow), ft = m.ch.foot, a0 = +m.ch.ay;
    const pRead = clamp(.08 + (bowlSkill(inn.bow) - 80) * .01 + (ft === 2 ? .06 : 0), .04, .28);
    if (rnd() < pRead) {
      const a1 = ft === 2 ? (spR ? Math.min(.56, a0 + .16) : Math.min(.9, Math.max(a0 + .2, .62)))
        : ft === 1 ? (spR ? Math.min(.56, a0 + .12) : Math.min(.9, Math.max(a0 + .18, .6)))
        : (spR ? Math.max(.16, a0 - .14) : Math.max(.08, a0 - .2));
      if (Math.abs(a1 - a0) > .05) {
        m.ch.ay = +a1.toFixed(3); m.ch._fwRead = ft;
        if (ft === 2 && m.ch.ax != null && isFinite(m.ch.ax)) m.ch.ax = +clamp(m.ch.ax + .08, -0.6, 0.5).toFixed(3);
        say(m, `👀 ${last(inn.bow)} spots ${last(inn.st)} ${ft === 2 ? "coming down the track and drags it shorter" : ft === 1 ? "lunging forward early and bangs it in short" : "hanging back in the crease and pitches it right up"}!`, "info");
      }
    }
  }
  const before34={B:inn.B,dots:inn.dots,R:inn.R};
  let intent = m.ch.bat || "neu"; const bat = inn.st, bowl = inn.bow, del = m.ch.bowl || "good", stc = m.ch.stance || 0;
  if (bat == null || bowl == null || !P[bat] || !P[bowl]) {
    m.ch = {};
    return false;
  }
  const weakHit = !!m.tac && !canSix(bat);
  if (weakHit && intent === "hard") { intent = "agg"; m.ch.pwr = "neu"; } // cannot clear the rope: lofted power becomes a hard grounded shot
  if (m.tac && m.ch.wang != null && isFinite(m.ch.wang) && m.ch.pwr !== "def" && m.ch.pwr !== "leave" && m.ch.bat !== "def" && m.ch.wAim == null) {
    // Keep the ball tightly aligned with the user's chosen drag direction (bounded to +-8 deg max and never flipping sides)
    const origW = ((Number(m.ch.wang) % 360) + 360) % 360;
    m.ch.wAim = origW;
    const g = (rnd() + rnd() + rnd() - 1.5) * 1.35;
    const err = clamp(g * aimSd(m, inn, bat, bowl, m.ch.pwr, del) * (m.ch.autoBat || m.ch.aiAim ? 1 : ({ p: .25, g: .55, e: 0, l: 0 })[m.ch.tm] ?? 1), -15, 15); // v617: perfect goes where you aimed; early and late have their own drift in ball615, never both
    let nw = ((Math.round(origW + err) % 360) + 360) % 360;
    if (origW >= 15 && origW <= 168) nw = clamp(nw, 15, 172);
    else if (origW >= 192 && origW <= 345) nw = clamp(nw, 188, 345);
    m.ch.wang = nw;
    { (inn.aimH = inn.aimH || []).push([inn.B, origW, m.ch.pwr || "neu", bat]); if (inn.aimH.length > 12) inn.aimH.shift(); }
    m.ch.wErr = ((nw - origW + 540) % 360) - 180; // what really happened (after the side clamp), so 'aimed vs went' is exact
  }
  const ln = m.ch.line === "st" || m.ch.line === "leg" ? "st" : "off", B = inn.bt[bat] || { r: 0, b: 0, f: 0, s: 0, out: "", pos: 1 }, W = inn.bw[bowl] || (inn.bw[bowl] = { b: 0, r: 0, w: 0, o: Object.keys(inn.bw).length + 1 });
  const ov = `${Math.floor(inn.B / 6)}.${inn.B % 6 + 1}`, pre = `${ov} ${last(bowl)} to ${last(bat)}`;
  // Bowler Execution Fatigue: spamming >2 yorkers or bouncers in the last 4 balls increases miss rate (turning attempted yorker into a full toss or bouncer into a sit-up length ball)
  const recentBowl4 = ((inn.dh && inn.dh[bowl]) || []).slice(-4);
  const yorkSpamCnt = del === "york" ? recentBowl4.filter(x => x === "york").length : 0;
  const bncSpamCnt = del === "bounce" ? recentBowl4.filter(x => x === "bounce").length : 0;
  const enFatigue = Math.max(0, 0.85 - energy(inn, bowl)) * 0.18;
  // execution risk is judged by WHERE the ball lands, not by the chip picked: a 'good length' or 'slower ball' chip dropped on the yorker spot is still a yorker attempt
  const ayB = (m.tac && m.ch && m.ch.ay != null && isFinite(m.ch.ay)) ? m.ch.ay : null, spB = isSpin(bowl);
  const yZone = !spB && (del === "york" || (ayB != null && ayB < 0.18)), bZone = !spB && (del === "bounce" || (ayB != null && ayB >= 0.66));
  const toeZone = spB && ayB != null && ayB < 0.16; // a spinner tossing it right up to the toes: a slow full ball, no turn or variation to hide behind
  const noSpecY = !!(m.ch && m.ch.noSpecLen) || (m.tac && yZone && !arsenal(bowl).includes("Y"));
  const missP = yZone
    ? (noSpecY ? 0.5 : clamp((.035 + (m.ch && m.ch.slowYork ? .09 : 0) + Math.max(0, 78 - ATT(bowl).ct) * .0055 + Math.max(0, yorkSpamCnt - 1) * 0.09 + enFatigue) * (special(bowl) && special(bowl).d === "york" ? .45 : 1) + (m.dew && m.cur % 2 === 1 ? .035 : 0), .02, .38))
    : bZone ? ((m.ch && m.ch.noSpecLen) ? 0.30 : clamp(Math.max(0, bncSpamCnt - 1) * 0.10 + enFatigue, 0, 0.28))
    : toeZone ? clamp(0.5 + (85 - bowlSkill(bowl)) * 0.006 + enFatigue, 0.42, 0.62) : 0;
  const del0 = toeZone && ["googly", "arm", "flight", "carrom"].includes(del) ? "stock" : del; // at the toes a googly or arm ball has no room to do anything
  const missed = rnd() < missP;
  const eff = missed ? (yZone || toeZone ? "full" : "good") : del0;
  if (m.ch) m.ch._missLen = missed && (yZone || toeZone) ? 1 : 0;
  // 360-Wheel Surprise Length-Read Check: if user only dragged the wheel (no explicit shot chip) and bowler bowled a surprise Yorker or Bouncer,
  // check if batter reads the length in time (gated by effBatRating vs effBowlRating & pre-meditated stance)
  const isSurpVar = (!isSpin(bowl) && (eff === "york" || eff === "bounce")) || (isSpin(bowl) && (eff === "googly" || eff === "arm" || (m.ch && m.ch.vtype === "carrom")));
  if (m.tac && m.ch && m.ch.wang != null && isSurpVar) {
    const spH0 = (inn.spotHist && inn.spotHist[bowl]) || [];
    const prevD = spH0.length ? spH0[spH0.length - 1].del : null;
    if (prevD && prevD !== eff) {
      const bR = effBatRating(m, inn, bat), wR = effBowlRating(m, inn, bowl);
      const misreadP = clamp(0.12 + (wR - bR) * 0.011 + (Math.abs(stc) >= 0.22 ? 0.08 : 0) + (m.ch.pwr === "hard" ? 0.06 : 0), 0.03, 0.28);
      if (rnd() < misreadP) m.ch._lenMisread = 1;
    }
  }
  if (m.ch) m.ch._h600 = m.tac && !m.ch.autoBat && !m.ch.aiAim ? 1 : 0; /* v600: only the real ball of a real person, never the computer's own planning */
  const probs = ballProbs(m, inn, bat, bowl, intent, del, eff, ln), why = m._why || [];
  if (del === "york" && yorkExtra(m, inn, bowl) > 0) say(m, `${pre}: ${nm(bat)} has read the yorker coming.`, "info");
  else if (m.tac && m.ch && m.ch._spotRep >= 2) say(m, `${pre}: ${nm(bat)} was waiting on that exact spot from ${last(bowl)}!`, "info");
  else if (m.tac && m.ch && m.ch._batShRep >= 2) say(m, `${pre}: ${last(bowl)} sees ${last(bat)} trying the same shot again!`, "info");
  (inn.vh = inn.vh || {})[bowl] = (inn.vh[bowl] || []).concat(del + "@" + ((m.ch && m.ch.vtype) || "")).slice(-6);
  (inn.dh[bowl] = inn.dh[bowl] || []).push(del); if (inn.dh[bowl].length > 6) inn.dh[bowl].shift();
  (inn.ih = inn.ih || []).push(bat + ":" + intent); if (inn.ih.length > 8) inn.ih.shift();
  if (m.tac && m.ch) {
    const spEntry = { ax: m.ch.ax != null ? m.ch.ax : 0.18, ay: m.ch.ay != null ? m.ch.ay : 0.42, del, vtype: m.ch.vtype || del, ln: m.ch.line || "off", bside: m.ch.bside || "otw" };
    const spH = (inn.spotHist = inn.spotHist || {})[bowl] = (inn.spotHist[bowl] || []);
    spH.push(spEntry);
    if (spH.length > 8) spH.shift();
    const tmH = (inn.teamSpotHist = inn.teamSpotHist || []);
    tmH.push(spEntry);
    if (tmH.length > 12) tmH.shift();
    const bSH = (inn.batShHist = inn.batShHist || {})[bat] = (inn.batShHist[bat] || []);
    bSH.push({ shot: m.ch.shot || "drive", wang: m.ch.wang, pwr: m.ch.pwr || "neu", stc: m.ch.stance || 0 });
    if (global.__AUD) { try { /* balance.js audit hook (does nothing in a normal game) */ const sp = isSpin(bowl), ay = m.ch.ay != null && isFinite(m.ch.ay) ? +m.ch.ay : null, rawAx = m.ch.ax != null && isFinite(m.ch.ax) ? +m.ch.ax : (m.ch.line === "off" ? 0.24 : m.ch.line === "leg" ? -0.22 : 0);
      const eAx = rawAx - (Number(m.ch.stance) || 0) * 0.85 + arrShift(m, bowl, ay), ln3 = eAx > 0.14 ? "off" : eAx < -0.14 ? "leg" : "st";
      const z = ay == null ? null : sp ? (ay < 0.16 ? "york" : ay < 0.30 ? "full" : ay < 0.44 ? "good" : "short") : lenZone(ay);
      global.__AUD.push({ sh: m.ch.shot, pw: m.ch.pwr, ai: !!(m.ch.aiAim || m.ch.autoBat), sp, z, ln3, fit: shotLevel(m.ch.shot, m.ch.bowl || "good", z, ln3, sp, shotProf(bat), eAx), del: m.ch.bowl, B: inn.B, tb: TB(m, inn) }); } catch (e) { } }
    if (bSH.length > 6) bSH.shift();
  }
  let res;
  const fh = !!inn.fh;
  const isBouncerBall = !isSpin(bowl) && (m.ch && m.ch.ay != null && isFinite(m.ch.ay) ? m.ch.ay >= 0.80 : del === "bounce"); // only a true bouncer (head-high zone) counts toward the 2-an-over limit
  // v616: a person who plays a shot at a ball he can reach gets to play it; only if he then misses can it be a wide. A ball that is hit is never a wide.
  const swung616 = !!(m.tac && m.ch && m.ch._h600 && !m.fc && !m.od && m.ch.wang != null && m.ch.pwr !== "def" && m.ch.pwr !== "leave" && m.ch.shot !== "def" && m.ch.shot !== "leave" && intent !== "def"), reach616 = swung616 && !(m.ch.ax > 1.1 || m.ch.ax < -.62);
  const forcedWd = wideAim(m, del) && !reach616;
  const _axAbs = m.ch && m.ch.ax != null && isFinite(m.ch.ax) ? Math.abs(m.ch.ax) : 0;
  const randExtra = m.tac
    ? (!forcedWd && !isSpin(bowl) && (del === "york" || del === "bounce") && rnd() < (XTRA[del] || 0.02) * 0.45 * (bowlSkill(bowl) > 85 ? .65 : 1))
    : (rnd() < XTRA[del] * (bowlSkill(bowl) > 85 ? .7 : 1));
  const third617 = isBouncerBall && !forcedWd && (inn.bc || 0) >= 2, nb617 = swung616 && !forcedWd && (third617 || randExtra); // v617: a no-ball that you hit: your runs and one more, a free hit next, and only a run-out could get you out
  if (third617 && !nb617) {
    inn.R += 1; inn.ex += 1; W.r += 1; inn.ov.push("nb"); res = { r: 1, x: "nb" }; inn.fh = true;
    m.ch._thirdBouncer = 1;
    say(m, `${pre}: That's a third short ball / bouncer this over (max 2 allowed) — called NO-BALL! One extra. 🆓 FREE HIT next ball!`, "x");
  } else if (!nb617 && (forcedWd || randExtra)) { // way down the leg side (or wide outside off) or overstepped front-foot no-ball
    const nb = !forcedWd && ((del === "york" || del === "bounce") || (del !== "wide" && rnd() < (isSpin(bowl) ? 0.18 : 0.30))); // a ball aimed far wide is a wide, never a no-ball
    if (!nb && !m.tac && m.ch) m.ch.ax = m.ch.line === "leg" ? -0.68 : 0.85;
    inn.R += 1; inn.ex += 1; W.r += 1; inn.ov.push(nb ? "nb" : "wd");
    res = { r: 1, x: nb ? "nb" : "wd" }; if (nb || fh) inn.fh = true; // a wide on a free hit keeps the free hit
    const isOffWide = m.ch && m.ch.ax != null ? m.ch.ax > 0 : (!m.ch || m.ch.line !== "leg");
    const w5a = nb ? 1 : wideExtra(m, inn, W, m.ch ? m.ch.ax : null, bowl, false); if (w5a === 5) { res.r = 5; res.wd5 = true; }
    say(m, `${pre}: ${nb ? "No-ball! Overstepped the popping crease" : (isOffWide ? "Wide! Way outside off, out of reach" : "Wide! Strays down the leg side")}${w5a === 5 ? W5TXT : " — one extra."}${nb || fh ? " 🆓 FREE HIT next ball!" : ""}`, "x");
  } else if (m.ch && (m.ch.shot === "leave" || m.ch.pwr === "leave")) {
    // Batter chose to LEAVE the ball (shoulders arms)
    const rawAxL = m.ch.ax != null && isFinite(m.ch.ax) ? m.ch.ax : (m.ch.line === "off" ? 0.25 : m.ch.line === "leg" ? -0.22 : 0);
    const finAxL = rawAxL + arrShift(m, bowl, m.ch.ay, bat) * 0.65;
    const WL = wideLines(m), offLeaveLim = WL.off, legLeaveLim = WL.leg;
    if (rawAxL > offLeaveLim || rawAxL < legLeaveLim || finAxL > offLeaveLim + 0.03 || finAxL < legLeaveLim - 0.03 || (!m.tac && eff === "wide")) {
      // Wide delivery left alone -> called Wide!
      inn.R += 1; inn.ex += 1; W.r += 1; inn.ov.push("wd");
      if (fh) inn.fh = true;
      res = { r: 1, x: "wd", shot: "Leave" };
      const w5b = wideExtra(m, inn, W, rawAxL, bowl, true); if (w5b === 5) { res.r = 5; res.wd5 = true; }
      say(m, `${pre}: ${last(bat)} leaves it well alone — called Wide!${w5b === 5 ? W5TXT : " One extra."}${fh ? " 🆓 FREE HIT next ball!" : ""}`, "x");
    } else {
      if (isBouncerBall) inn.bc = (inn.bc || 0) + 1;
      inn.fh = false;
      inn.en = inn.en || {}; { const _tmW = DEV_FX.teams && DEV_FX.teams[inn.bowl]; const _strM = (_tmW && _tmW.staff && _tmW.staff.str) ? ((_tmW.staffFx && _tmW.staffFx.strDrainMul) || .75) : 1; inn.en[bowl] = Math.max(.2, energy(inn, bowl) - (isSpin(bowl) ? .012 : .026) * _strM); }
      inn.B++; W.b++; B.b++;
      const arrAxL = rawAxL + arrShift(m, bowl, m.ch.ay, bat);
      const hittingStumps = Math.abs(arrAxL) <= 0.13 && eff !== "bounce" && (m.ch.ay == null || m.ch.ay < 0.56);
      if (!fh && hittingStumps && rnd() < 0.42) {
        const how = (eff === "york" || eff === "full" || rnd() < 0.55) ? "bowled" : "lbw";
        const ht = how === "bowled" ? `b ${last(bowl)}` : `lbw b ${last(bowl)}`;
        W.w++; inn.W++; B.out = ht; inn.ov.push("W"); inn.fow.push(`${inn.R}-${inn.W} (${last(bat)}, ${Math.floor(inn.B / 6)}.${inn.B % 6})`);
        say(m, `${pre}: OUT! ${DNAME[eff]}, ${last(bat)} shoulders arms to a ball on the stumps — ${how === "bowled" ? "timber!" : "trapped plumb in front!"} ${nm(bat)} ${ht} ${B.r} (${B.b})`, "w");
        res = { r: 0, w: 1, how: ht, hk: how, drs: how === "lbw" ? "lbw" : undefined, shot: "Leave" };
        inn.st = null; inn.wp = true;
      } else {
        inn.ov.push("•");
        say(m, `${pre}: ${DNAME[eff]}, ${pick(["left alone outside off, through to the keeper", "shoulders arms — good leave, the keeper collects", "watched carefully into the keeper's gloves, no run"])}.`, "");
        res = { r: 0, kp: 2, ang: 3, shot: "Leave" };
      }
    }
  } else {
    const ph615 = m.tac && !m.fc && !m.od && m.ch._h600 && m.ch.pwr !== "def" && intent !== "def" && m.ch.shot !== "def" && m.ch.wang != null && global.__OLD615 !== true ? (lineFirst615(m, inn, bat, bowl, eff), dir620(m, inn), ball615(m, inn, bat, probs)) : null; m.ch._ph = ph615 || undefined;
    let o = ph615 ? ph615.o : pickW(probs), forceHow = null; const dn = (eff === "good" && !isSpin(bowl) && m.ch && m.ch.ay != null && m.ch.ay >= 0.18 && m.ch.ay < 0.34) ? "full length ball" : (eff === "bounce" && !isSpin(bowl) && m.ch && m.ch.ay != null && m.ch.ay < 0.76) ? "short of a length ball" : DNAME[eff];
    if (m.ch && m.ch.pwr === "def" && o !== "w") o = "d";
    if (!ph615 && chase(m) && (o === "1" || o === "2")) { const rpb = (m.tgt - inn.R) / Math.max(1, TB(m, inn) - inn.B); if (rpb > 1.4 && rnd() < .008) { o = "w"; forceHow = "runout"; } } // pushing for the extra run
    if (!ph615 && o === "w" && !forceHow && chase(m) && intent === "hard" && rnd() < .05) forceHow = "runout";
    inn.fh = false; let fx = "";
    if ((fh || nb617) && o === "w" && forceHow !== "runout") o = rnd() < .5 ? "d" : "1"; // free hit: only a run-out counts
    // T20 Wide Rule on missed swings: if a ball passes outside the leg-side or off-side wide tramline and the batter misses (dot ball), it is called a Wide!
    const rawAxBall = (m.ch && m.ch.ax != null && isFinite(m.ch.ax)) ? m.ch.ax : 0;
    const arrAxBall = rawAxBall + arrShift(m, bowl, m.ch && m.ch.ay, bat);
    // A wide needs a miss: past the wide line (after swing/turn) a dot ball is a miss more often the further out it is (certain at the outer line). Contact (runs or a wicket) is never a wide.
    const WLb = wideLines(m);
    const missP = arrAxBall > WLb.off ? 0.75 + 0.25 * clamp((arrAxBall - WLb.off) / (WLb.offOut - WLb.off), 0, 1) : arrAxBall < WLb.leg ? 0.75 + 0.25 * clamp((WLb.leg - arrAxBall) / (WLb.leg - WLb.legOut), 0, 1) : 0;
    const isWideMiss = m.tac && o === "d" && !nb617 && !(ph615 && !ph615.miss) && missP > 0 && rnd() < missP;
    const isOffWideMiss = isWideMiss && rawAxBall > 0, isLegWideMiss = isWideMiss && rawAxBall <= 0;
    if (isLegWideMiss || isOffWideMiss) {
      inn.R += 1; inn.ex += 1; W.r += 1; inn.ov.push("wd");
      if (fh) inn.fh = true; // Free Hit carries over on a Wide!
      res = { r: 1, x: "wd" };
      const w5c = wideExtra(m, inn, W, rawAxBall, bowl, false); if (w5c === 5) { res.r = 5; res.wd5 = true; }
      say(m, `${pre}: Wide! ${isOffWideMiss ? "Sails past the off-side tramline" : "Strays down the leg side past the pads"}${w5c === 5 ? W5TXT : " — one extra."}${fh ? " 🆓 FREE HIT next ball!" : ""}`, "x");
    } else {
    if (isBouncerBall) inn.bc = (inn.bc || 0) + 1;
    let preHow = null;
    if (o === "w") {
      preHow = forceHow || (ph615 ? (ph615.miss ? pickW({ ...(HOW[eff] || { cb: 1 }), caught: 0 }) || "cb" : "caught") : pickW(HOW[eff] || { caught: 1 }));
      const flown = ph615 && !ph615.miss; if (!flown && !forceHow && preHow === "caught" && m.tac && m.ch && (m.ch.pwr === "def" || ((m.ch.pwr === "neu" || m.ch.pwr === "rot") && rnd() < 0.68))) {
        if (Math.abs(rawAxBall) <= 0.14 && eff !== "wide") preHow = rnd() < 0.54 ? "bowled" : "lbw";
        else if (rawAxBall > 0.14) preHow = rnd() < 0.80 ? "cb" : "bowled";
        else preHow = "cb";
      }
      if (!forceHow && !flown) {
        if (ln === "st" && Math.abs(rawAxBall) <= 0.14 && eff !== "wide" && rnd() < (eff === "full" ? .40 : .24)) preHow = rnd() < .54 ? "bowled" : "lbw";
        if (preHow === "lbw" && (m.ch.line === "off" || rawAxBall > 0.14) && eff !== "slow") preHow = rnd() < .18 ? "bowled" : eff === "york" ? "bowled" : "cb";
        else if (preHow === "lbw" && (m.ch.line === "leg" || rawAxBall < -0.14)) preHow = "caught"; // Law 36.1(d): pitching outside leg stump can NEVER be LBW!
        if (m.tac && (m.ch.foot === 2 || m.ch.shot === "charge") && isSpin(bowl) && eff !== "wide" && rnd() < .40) preHow = "stumped"; /* v363: down the track and beaten: the keeper whips the bails off */
        else if (m.tac && (m.ch.foot === 2 || m.ch.shot === "charge") && !isSpin(bowl) && eff !== "wide" && rnd() < .32) preHow = rnd() < .55 ? "bowled" : "cb"; /* v528: charging pace beaten for pace -> bowled/edged */
        else if (m.tac && m.ch.foot === -1 && (eff === "york" || eff === "full" || eff === "flight") && Math.abs(rawAxBall) <= 0.16 && rnd() < .5) preHow = rnd() < .5 ? "bowled" : (m.ch.line === "leg" || rawAxBall < -0.14) ? "bowled" : "lbw"; /* stuck on the back foot to a full one */
        if (preHow === "bowled" && rawAxBall < -0.18 && (!m.ch || m.ch._crossEdge !== "cramped_cut")) preHow = "caught";
        if (m.tac && rawAxBall < WLb.leg && (preHow === "bowled" || preHow === "lbw")) preHow = rnd() < 0.65 ? "cb" : "caught"; // down the leg side: strangled to keeper (cb) or tickled fine (caught), never bowled/lbw
        if (m.ch && m.ch._crossEdge === "exposed_stumps") preHow = rnd() < .68 ? "bowled" : "lbw";
        if ((eff === "bounce" || (m.ch && m.ch.ay != null && m.ch.ay >= .7)) && (preHow === "bowled" || preHow === "lbw")) preHow = rnd() < .7 ? "caught" : "cb"; // a bouncer goes over the stumps: it gets you gloved or top-edged, never lbw
        else if (m.ch && m.ch._crossEdge === "york_cut") preHow = rnd() < .58 ? "bowled" : "cb";
        else if (m.ch && m.ch._crossEdge === "cramped_cut") preHow = rnd() < .42 ? "bowled" : "cb";
        else if (m.ch && (m.ch._crossEdge === "wide_off_to_leg" || m.ch._crossEdge === "off_to_leg")) preHow = rnd() < .62 ? "caught" : rnd() < .45 ? "bowled" : "cb";
        if (why.includes("F:trap")) preHow = "caught"; if (why.includes("F:ring") && rnd() < .6) preHow = rnd() < .5 ? "cb" : "caught"; }
      if (preHow === "caught") m._ct579 = flown && ph615.f && ph615.f.bow ? bowl : pickCatcher(inn, bowl);
      if (preHow === "caught" && !flown && rnd() < catchDropP(inn, m._ct579)) { o = rnd() < .6 ? "1" : "d"; preHow = null; fx = ` DROPPED! ${pick(["A sitter goes down", "Put down in the deep", "Spilled — that should have been taken", "Through the fingers"])} — ${last(bat)} survives.`; }
    }
    { // keeper quality: a sharp keeper takes the edge and the stumping, a weak one misses chances
      if (o === "w" && (preHow === "cb" || preHow === "stumped")) { const KQ = keeperQ(inn), kq = KQ.kq; const miss = KQ.noWK ? (preHow === "stumped" ? .45 : .33) : clamp(.085 - (kq - 76) * .0042, .008, .15); /* v579: no keeper = a stand-in drops about 1 in 3 edges */ if (rnd() < miss) { o = preHow === "stumped" ? "d" : "1"; fx = preHow === "stumped" ? ` Missed stumping! ${last(bat)} was miles out.` : ` Edged… and DROPPED behind the stumps!`; preHow = null; } }
      const ns = inn.ns, Rb = ATT(bat), Rn = ns != null ? ATT(ns) : Rb, Bn = ns != null ? inn.bt[ns] : null, tired = (B.b || 0) >= 40 || (Bn && Bn.b >= 40);
      const runQ = ((Rb.rt || 55) + (Rn.rt || 55)) / 2 + (m.nets ? 0 : 6 * chemOf(bat, ns)); // running between the wickets: quick pairs turn ones into twos, slow or tired ones risk the second; v372: partners who have batted a lot together read each other's calls
      if (ph615) { /* the running is in the path already */ if (o === "2" && !nb617 && ph615.left < 6.95 && rnd() < .035) { m._roComp = 1; o = "w"; forceHow = "runout"; preHow = "runout"; } }
      else if (o === "1" && !fh && rnd() < clamp((runQ - 60) * .004, 0, .08)) { o = "2"; fx = fx || " Quick running — turned the one into two!"; }
      else if (o === "2" && rnd() < (tired ? .006 : 0) + clamp((55 - runQ) * .0005, 0, .006)) { m._roComp = 1; o = "w"; forceHow = "runout"; preHow = "runout"; fx = ""; }
      if (!ph615 && (o === "1" || o === "2") && (intent === "agg" || intent === "hard")) { const gun = Math.max(...inn.bx.map(i => STY(i).fld || 60)); if (gun >= 80 && rnd() < (gun - 78) * .00025) { m._roComp = o === "2" ? 1 : 0; o = "w"; forceHow = "runout"; preHow = "runout"; fx = ""; } } // a gun fielder's direct hit
      // protecting the tail: a set batter with a tail-ender at the other end turns down singles until the last ball of the over
      if (ph615) { /* v617: your runs are your runs */ }
      else if (o === "1" && Bn && batSkill(ns) < 55 && (B.b || 0) >= 10 && batSkill(bat) >= 70 && inn.B % 6 !== 5 && rnd() < .55) { o = "d"; fx = ` ${last(bat)} turns down the single — keeping the strike away from ${last(ns)}.`; }
      else if (o === "d" && Bn && batSkill(ns) < 55 && (B.b || 0) >= 10 && batSkill(bat) >= 70 && inn.B % 6 === 5 && intent !== "def" && rnd() < .35) { o = "1"; fx = ` Takes a single off the last ball to keep the strike.`; }
    }
    if (o === "d" && !m.nets && !nb617 && !fx && (ph615 ? ph615.miss : !m.ch._h600 && m.ch.pwr !== "def" && intent !== "def")) { const KQ = keeperQ(inn), pb = KQ.noWK ? .08 : clamp(.006 + (85 - KQ.kq) * .001, .002, .02); if (rnd() < pb) { m._bye579 = rnd() < .2 ? 4 : 1; fx = fx || (m._bye579 === 4 ? " Four byes! It beats the keeper and races away." : KQ.noWK ? " Byes — the stand-in keeper can't gather it." : " Byes — it beats the keeper."); } }
    else if (!ph615 && o === "1" && !m.nets && intent !== "def") { const f0 = pickCatcher(inn, bowl), ag = getSubStats(f0).fld.agi; /* v579: the ball goes to a real fielder - a slow one misfields, a quick one cuts off the single */ if (ag < 72 && rnd() < (72 - ag) * .004) { o = "2"; fx = fx || ` Misfield by ${last(f0)} — an extra run.`; } else if (ag >= 86 && rnd() < (ag - 85) * .004) { o = "d"; fx = fx || ` Brilliant stop by ${last(f0)} — no run.`; } }
    if (ph615 && ph615.drop) fx = " DROPPED! " + pick(["A sitter goes down", "Through the fingers", "He got there, but it popped out"]) + ` — ${last(bat)} survives.`;
    else if (ph615) { }
    else if (o === "4" && rnd() < saveP(inn)) { o = "2"; fx = " What a save on the rope! Saved two."; }
    else if (o === "1" && rnd() < throwP(inn)) { o = "3"; fx = " Wild throw — two overthrows!"; }
    learn(m, bat, bowl, del, o === "w" || o === "d" ? 0 : +o, o === "w", null); wpRec(m, inn); ixRec(m, inn, intent, o === "w" || o === "d" ? 0 : +o, o === "w");
    inn.en = inn.en || {}; { const _tmW = DEV_FX.teams && DEV_FX.teams[inn.bowl]; const _strM = (_tmW && _tmW.staff && _tmW.staff.str) ? ((_tmW.staffFx && _tmW.staffFx.strDrainMul) || .75) : 1; inn.en[bowl] = Math.max(.2, energy(inn, bowl) - (isSpin(bowl) ? .012 : .026) * _strM); }
    inn.B++; W.b++; B.b++;
    if (o === "w") {
      const how = preHow;
      const fld = inn.bx.filter(i => i !== bowl), wk = inn.bx.find(i => P[i][1] === "WK") || pick(fld.length ? fld : [bowl]);
      const outFld = fld.filter(i => i !== wk); const ht = how === "bowled" ? `b ${last(bowl)}` : how === "lbw" ? `lbw b ${last(bowl)}` : how === "stumped" ? `st ${last(wk)} b ${last(bowl)}` : how === "cb" ? `c ${last(wk)} b ${last(bowl)}` : how === "runout" ? `run out (${last(pick(outFld.length ? outFld : fld.length ? fld : [bowl]))})` : (() => { const f = m._ct579 != null && (fld.includes(m._ct579) || (ph615 && m._ct579 === bowl)) ? m._ct579 : pick(outFld.length ? outFld : fld.length ? fld : [bowl]); m._ct579 = null; return f === bowl ? `c & b ${last(bowl)}` : `c ${last(f)} b ${last(bowl)}`; })();
      if (how !== "runout") { W.w++; if (m.h2h) { const hk = bowl + ":" + bat; m.h2h[hk] = (m.h2h[hk] || 0) + 1; } }
      const roComp = (how === "runout" && m._roComp) ? 1 : 0; m._roComp = 0;
      if (roComp) { inn.R += 1; B.r += 1; W.r += 1; }
      inn.W++; B.out = ht; inn.ov.push(roComp ? "1+W" : "W"); inn.fow.push(`${inn.R}-${inn.W} (${last(bat)}, ${Math.floor(inn.B / 6)}.${inn.B % 6})`);
      const byB = how === "caught" && ph615 && !ph615.miss && ph615.f && ph615.f.bow; const ca = byB ? { ang: Math.round(m.ch.wang), pos: "the bowler", deep: false } : how === "caught" ? catchAt(inn, eff, isSpin(bowl), m.tac && m.ch ? m.ch.shot : null, m.tac && m.ch ? (ph615 && !ph615.miss && ph615.f ? (ph615.f.a + 360) % 360 : m.ch.wang) : null) : null;
      const story = { bowled: "cleaned up! Stumps everywhere", lbw: "trapped in front, given!", stumped: "beaten in the flight, stumped!", cb: "edged and taken behind!", caught: ca ? (ca.deep ? `goes for the big one — caught at ${ca.pos}!` : `mistimes it — taken ${byB ? "by" : "at"} ${ca.pos}!`) : "skied and taken!", runout: roComp ? "run out coming back for the second!" : "mix-up in the middle, run out!" }[how];
      const payW = ca && inn.fmv && inn.B - inn.fmv.B <= 8 && ca.pos && inn.fmv.to && ca.pos.toLowerCase() === inn.fmv.to.toLowerCase() ? ` The captain's move pays off — that's the fielder he just put at ${inn.fmv.to}!` : "";
      say(m, `${pre}: OUT! ${dn}, ${story} ${nm(bat)} ${ht} ${B.r} (${B.b})${payW}${payW ? "" : ph615 ? " " + why615(m, ph615, 0, 1, how) : becauseW(m, why, bat, bowl, how)}`, "w");
      res = { r: roComp, w: 1, how: ht, hk: how, drs: (how === "lbw" || how === "cb") ? how : undefined }; if (ca) res.ang = ca.ang; else if (how === "cb" || how === "stumped") res.ang = 5;
      inn.st = null; inn.wp = true;
    } else {
      let bye617 = 0; const r = o === "d" ? 0 : (weakHit && o === "6" ? 4 : Number(o));
      inn.R += r; B.r += r; W.r += r; if (r === 4) B.f++; if (r === 6) B.s++;
      if (m._bye579) { inn.R += m._bye579; inn.ex = (inn.ex || 0) + m._bye579; bye617 = m._bye579; m._bye579 = 0; } /* v579 byes: to the total and extras, not the batter or bowler */
      inn.ov.push(r === 0 ? "•" : String(r));
      // Lock in the exact finalShot BEFORE planShot so commentary text, 3D ball angle, and result banner are 100% consistent!
      const preLn = m.ch.line === "leg" ? "leg" : m.ch.line === "st" ? "st" : "off";
      const spBow = isSpin(bowl);
      const preZone = eff === "full" ? "ft" : (m.ch.ay != null && isFinite(m.ch.ay)) ? (spBow ? (m.ch.ay < 0.16 ? "york" : m.ch.ay < 0.30 ? "full" : m.ch.ay < 0.46 ? "good" : "short") : lenZone(m.ch.ay)) : null;
      let preChShot = (m.ch.shot === "def" && r >= 1) ? "" : m.ch.shot;
      if (r >= 6 && (preChShot === "punch" || preChShot === "sdrive")) preChShot = "loft"; else if (r >= 6 && preChShot === "sweep") preChShot = "slog_sweep";
      if (!preChShot) {
        preChShot = pickRealShot(bat, bowl, eff, preZone, preLn, m.ch.ax != null ? m.ch.ax - (Number(m.ch.stance) || 0) * 0.85 + arrShift(m, bowl, m.ch.ay) : m.ch.ax, m.ch.side || "any", intent === "hard" || r >= 6 ? "hard" : intent === "def" && !r ? "def" : "neu", "");
      }
      if (r >= 6 && preChShot === "punch") preChShot = "loft";
      // Real-Cricket Line Enforcement: Never allow a Cover Drive or Cut on a leg-side yorker or leg-stump delivery!
      {
        const rawAxEnf = (m.ch.ax != null && isFinite(m.ch.ax)) ? m.ch.ax : (preLn === "leg" ? -0.22 : preLn === "off" ? 0.24 : 0);
        const effAxEnf = rawAxEnf - (Number(m.ch.stance) || 0) * 0.85 + arrShift(m, bowl, m.ch.ay);
        const isLegEnf = effAxEnf < -0.05 || (preLn === "leg" && effAxEnf < 0.05);
        const isYorkEnf = !spBow && (eff === "york" || preZone === "york" || (m.ch.ay != null && m.ch.ay < 0.18));
        if ((isLegEnf || (isYorkEnf && effAxEnf < 0.08)) && ["drive", "cut", "late_cut", "upper_cut"].includes(preChShot)) {
          preChShot = isYorkEnf ? ((r >= 6 && shotProf(bat).heli) ? "heli" : (isLegEnf ? "flick" : "sdrive"))
                    : (preZone === "short" || preZone === "bouncer") ? "pull"
                    : (preChShot === "drive" && !isLegEnf ? "sdrive" : "flick");
          if (m.ch.wang != null && m.ch.wang < 162) {
            m.ch.wang = preChShot === "sdrive" ? (172 + Math.round(rnd() * 18)) : (214 + Math.round(rnd() * 32));
            m.ch.wAim = m.ch.wang;
            m.ch.wErr = 0;
          }
        }
        let nsPre = noCutOnStumps(preChShot, effAxEnf, preZone, m.ch.pwr);
        nsPre = lengthSanity(nsPre, m.ch.ay != null ? Number(m.ch.ay) : (m.dv && m.dv.y), effAxEnf, spBow);
        preChShot = nsPre;
      }
      m.ch.shot = preChShot;
      const sp0 = planShot(m, inn, bat, eff, intent, fx && /overthrows/.test(fx) ? 1 : r, spBow, !!(fx && /DROPPED/.test(fx))), mi = eff === "full" ? "Missed the yorker — " : "";
      const t = r === 0 ? `${dn}, ${sp0.txt}.` : r === 4 ? `FOUR! ${mi}${last(bat)} ${sp0.txt}.` : r === 6 ? `SIX! ${mi}${last(bat)} ${sp0.txt}` : `${dn} — ${last(bat)} ${sp0.txt}.`;
      const xtra = reactLine(m, inn, bat, r, sp0.ang, false);
      say(m, `${pre}: ${nb617 ? (third617 ? "NO-BALL, third bouncer of the over! " : "NO-BALL, he overstepped! ") : ""}${fh ? "🆓 Free hit — " : ""}${t}${xtra ? " " + xtra : ""}${fx}${ph615 && !fx ? (xtra && r >= 4 ? "" : " " + why615(m, ph615, r, 0, "")) : r >= 4 && !fx && !xtra ? becauseB(why, bat, bowl) : ""}${nb617 ? " One extra and a 🆓 FREE HIT next." : ""}`, r >= 4 ? "b" : "");
      if (r >= 4 && (m.tac || m.sk) && sp0.ang != null) (inn.bd = inn.bd || []).push([inn.B, sp0.ang]); /* remembered so an AI captain can plug the gap */
      if ((m.tac || m.sk) && sp0.ang != null && r >= 1) { (inn.zm = inn.zm || []).push([inn.B, Math.round(sp0.ang), r]); if (inn.zm.length > 30) inn.zm.shift(); }
      if(r>=1&&sp0.ang!=null&&m.lr?.[bat]?.a){
        const recent=m.lr[bat].a;recent.push([Math.round(sp0.ang),r]);
        if(recent.length>14)recent.shift();
      }
      res = { r, ang: sp0.ang }; if (bye617) res.bye = bye617; if (sp0.kp || bye617) { res.kp = bye617 ? 1 : sp0.kp; if (res.kp === 1 && !bye617 && !nb617 && rnd() < 0.42) { res.drs = (m.ch.line === "st" || (m.ch.ax != null && Math.abs(m.ch.ax) < 0.22)) ? "lbw" : "cb"; } }
      if ((r + bye617) % 2 === 1 && inn.ns != null) [inn.st, inn.ns] = [inn.ns, inn.st]; // one bye changes the ends too
      if (nb617) { inn.B--; W.b--; inn.R += 1; inn.ex = (inn.ex || 0) + 1; W.r += 1; inn.ov[inn.ov.length - 1] = r ? "nb+" + r : "nb"; res.r = r + 1; res.x = "nb"; inn.fh = true; if (third617) m.ch._thirdBouncer = 1; }
    }
    }
  }
  try { m._pendRes = res; umpire(m, inn, res, bat, bowl, now); } catch (e) { /* never block a ball */ } m._pendRes = null;
  if (m.tac && !isSpin(bowl) && m.ch && (m.ch.sw === "out" || m.ch.sw === "in") && revSwing(m, inn, bowl)) res.rv = 1;
  if (m.dew && m.cur % 2 === 1 && isSpin(bowl)) res.dew = 1;
  if (m.ch && m.ch.ax != null && isFinite(m.ch.ax) && m.ch.ay != null && isFinite(m.ch.ay)) { (inn.pm = inn.pm || []).push([+(+m.ch.ax).toFixed(2), +(+m.ch.ay).toFixed(2), res.w ? -1 : (res.r || 0), res.x ? 1 : 0, res.ang != null && !res.kp ? Math.round(res.ang) : null, bat]); if (inn.pm.length > 12) inn.pm.shift(); } /* this over's pitch map & wagon wheel */
  if (!res.x) inn.dots = res.w || res.r ? 0 : (inn.dots || 0) + 1;
  { /* milestones and hat-trick drama (shown as a banner; the batter celebrates in 3D) */
    const bB = inn.bt[bat];
    if (!res.x && !res.w && bB && res.r > 0 && bB.r - res.r < 50 && bB.r >= 50 || (!res.x && !res.w && bB && res.r > 0 && bB.r - res.r < 100 && bB.r >= 100)) {
      res.ms = bB.r >= 100 ? 100 : 50; res.msn = last(bat); res.msr = bB.r;
      say(m, res.ms === 100 ? `💯 HUNDRED! ${nm(bat)} raises the bat — ${bB.r} off ${bB.b}!` : `🏏 FIFTY! ${nm(bat)} raises the bat — ${bB.r} off ${bB.b}.`, "b");
    }
    if (!res.x) {
      if (res.w && res.hk !== "runout") { inn.hw = inn.hwb === inn.bow ? (inn.hw || 0) + 1 : 1; inn.hwb = inn.bow; } else inn.hw = 0;
      if (inn.hw === 2) { res.htb = last(inn.bow); say(m, `🔥 HAT-TRICK BALL! ${nm(inn.bow)} is on two in two.`, "info"); }
      else if (inn.hw >= 3) { res.hat = last(inn.bow); say(m, `🎩 HAT-TRICK! ${nm(inn.bow)} takes three in three!`, "w"); }
    }
  }
  const kph = isSpin(bowl) ? Math.round((del === "arm" ? 96 : del === "flight" ? 82 : 89) + (bowlSkill(bowl) - 80) * .25 + (rnd() - .5) * 4) : Math.round(((del === "slow" || m.ch.vtype === "slow") ? 120 : (m.ch.vtype === "offc" || m.ch.vtype === "legc") ? 132 : 142) + (bowlSkill(bowl) - 80) * .35 + (rnd() - .5) * 4);
  const finalLn = m.ch.line === "leg" ? "leg" : m.ch.line === "st" ? "st" : "off";
  const spFinal = isSpin(bowl);
  const finalZone = eff === "full" ? "ft" : (m.ch.ay != null && isFinite(m.ch.ay)) ? (spFinal ? (m.ch.ay < 0.16 ? "york" : m.ch.ay < 0.30 ? "full" : m.ch.ay < 0.46 ? "good" : "short") : lenZone(m.ch.ay)) : null;
  let rawChShot = (m.ch.shot === "def" && (res.r >= 1 || (res.w && res.hk === "runout"))) ? "" : m.ch.shot;
  if (res.r >= 6 && (rawChShot === "punch" || rawChShot === "sdrive")) rawChShot = "loft"; else if (res.r >= 6 && rawChShot === "sweep") rawChShot = "slog_sweep";
  let finalShot = rawChShot || pickRealShot(bat, bowl, eff, finalZone, finalLn, m.ch.ax != null ? m.ch.ax - (Number(m.ch.stance) || 0) * 0.85 + arrShift(m, bowl, m.ch.ay, bat) : m.ch.ax, res.ang != null ? (res.ang < 155 ? "off" : res.ang > 205 ? "leg" : "any") : "any", intent === "hard" || res.r >= 6 ? "hard" : intent === "def" && !res.r && !(res.w && res.hk === "runout") ? "def" : "neu", "");
  if ((del === "york" || finalZone === "york") && (finalShot === "cut" || finalShot === "hook" || finalShot === "pull" || finalShot === "upper_cut")) finalShot = res.r >= 6 ? "loft" : finalShot === "cut" ? "drive" : "flick";
  if (res.r >= 6 && ["def", "late_cut", "leg_glance", "punch", "on_drive", "off_drive"].includes(finalShot)) finalShot = (del === "york" || finalZone === "york") ? "heli" : "loft";
  if (res.r >= 6 && (finalShot === "punch" || finalShot === "sdrive")) finalShot = "loft"; else if (res.r >= 6 && finalShot === "sweep") finalShot = "slog_sweep";
  {
    const rawAxF = (m.ch.ax != null && isFinite(m.ch.ax)) ? m.ch.ax : (finalLn === "leg" ? -0.22 : finalLn === "off" ? 0.24 : 0);
    const effAxF = rawAxF - (Number(m.ch.stance) || 0) * 0.85 + arrShift(m, bowl, m.ch.ay);
    const isLegF = effAxF < -0.05 || (finalLn === "leg" && effAxF < 0.05);
    const isYorkF = !spFinal && (eff === "york" || finalZone === "york" || (m.ch.ay != null && m.ch.ay < 0.18));
    const isCutterNipIn = m.ch && m.ch.vtype === "offc" && effAxF < 0.22;
    if (isCutterNipIn && (finalShot === "cut" || finalShot === "late_cut" || finalShot === "upper_cut")) {
      finalShot = effAxF < 0.04 ? "flick" : (finalZone === "short" || finalZone === "bouncer") ? "punch" : "drive";
      m.ch.shot = finalShot;
    }
    if ((isLegF || (isYorkF && effAxF < 0.08)) && ["drive", "cut", "late_cut", "upper_cut"].includes(finalShot)) {
      finalShot = isYorkF ? (isLegF ? "flick" : "sdrive") : (finalZone === "short" || finalZone === "bouncer") ? "pull" : "flick";
      m.ch.shot = finalShot;
      if (m.ch._crossEdge === "cramped_cut") delete m.ch._crossEdge;
    }
    { let ns = noCutOnStumps(finalShot, effAxF, finalZone, m.ch.pwr); ns = lengthSanity(ns, m.ch.ay != null ? Number(m.ch.ay) : (m.dv && m.dv.y), effAxF, isSpin(bowl)); if (ns !== finalShot) { finalShot = ns; m.ch.shot = ns; } } /* judged on where the ball ARRIVES (after swing / seam / spin), never cut a ball coming onto the stumps */
  }
  if ((finalShot === "def" || finalShot === "leave") && m.ch._ph) { finalShot = m.ch.ax > .12 ? "cut" : m.ch.wang > 200 ? "pull" : "punch"; m.ch.shot = finalShot; } // v617: a person who attacked is never shown blocking
  /* v362 (user): the shot you SEE must go where the ball goes. Risk is still judged on the shot that was chosen (rawShot), but the shot shown and
     animated is checked against the ball's real direction (0 = behind the keeper, 90 = point, 180 = straight, 270 = square leg); if it can't go
     there (an upper cut to mid-on, a punch to third man, a pull behind the keeper) it becomes the natural shot for that direction */
  if (finalShot && finalShot !== "def" && finalShot !== "leave" && res.ang != null && isFinite(res.ang) && res.ang > 5 && !(res.w && res.hk !== "caught" && res.hk !== "c" && res.hk !== "ct")) {
    const a0 = ((Math.round(res.ang) % 360) + 360) % 360;
    if (!shotFitsDir(finalShot, a0)) { const ns = shotForDir(a0, finalZone, isSpin(bowl), intent === "hard" || res.r >= 6, shotProf(bat), batShots(bat)); if (ns && ns !== finalShot) { m.ch._dirFix = finalShot + ">" + ns; finalShot = ns; } }
  }
  try { banditRecBall(m, inn, intent, del, res); } catch (e) {}
  try { cfrRecBall(m, inn, intent, res); } catch (e) {}
  if (AlphaCr) {
    try {
      const view34={...inn,...before34,st:bat,bow:bowl};
      if(!res.x)AlphaCr.recordBall(_acApi,m,view34,intent,del);
      AlphaCr.learn34?.(_acApi,m,view34,intent,del,res,manualBat34.delete(m.ch),manualBowl34.delete(m.ch));
      if(!res.x)inn.seq5=AlphaCr.append5?.(inn,del,intent,res.r,res.w);
      if (m._acTrace && res && res.r >= 4 && res.ang != null && isFinite(res.ang)) {
        const a0 = ((Math.round(res.ang) % 360) + 360) % 360;
        const reg = Object.keys(REG).find(k => inReg(a0, REG[k][0], REG[k][1])) || (a0 >= 150 && a0 <= 210 ? "straight" : a0 < 150 ? "cover" : "leg");
        const bzone = (reg === "cover" || reg === "point" || reg === "third") ? "off" : (reg === "leg" || reg === "fine") ? "leg" : "straight";
        const xSnap = AlphaCr.encodeState(_acApi, m, inn);
        m._acTrace.push({ t: "fldz", x: xSnap, reg, r: res.r, team: inn.bowl });
        m._acTrace.push({ t: "batz", x: xSnap, zone: bzone, r: res.r, team: inn.bat });
      }
    } catch (e) {}
  }
  { // Fair-Play & Tactical Audit Telemetry (tracks shot-spam, spot-spam, cross-batted off-to-leg exploits, and yorker-cut exploits)
    const A = inn.audit = inn.audit || { balls: 0, shots: {}, maxShotStreak: { shot: "", count: 0, bat: "" }, _curSh: { shot: "", count: 0, bat: "" }, shotSpamPenalties: 0, crossLineCount: 0, crossLineWkts: 0, yorkerCutCount: 0, yorkerCutWkts: 0, spotSpamCount: 0, spotSpamRuns: 0, maxSpotStreak: { count: 0, bowl: "" }, wideCheeseCount: 0, nonSpecAttempts: 0, nonSpecMisfires: 0 };
    A.balls++;
    if (!res.x) {
      const shKey = (res.shot === "Leave" || m.ch.pwr === "leave") ? "leave" : (finalShot || "drive");
      A.shots[shKey] = (A.shots[shKey] || 0) + 1;
      if (shKey !== "def" && shKey !== "leave") {
        if (A._curSh.shot === shKey && A._curSh.bat === nm(bat)) A._curSh.count++;
        else A._curSh = { shot: shKey, count: 1, bat: nm(bat) };
        if (A._curSh.count > (A.maxShotStreak.count || 0)) A.maxShotStreak = { ...A._curSh };
      }
      if (m.ch && m.ch._batShRep >= 1) A.shotSpamPenalties++;
      if (m.ch && (m.ch._crossEdge === "wide_off_to_leg" || m.ch._crossEdge === "off_to_leg" || m.ch._crossEdge === "cramped_cut")) {
        A.crossLineCount++;
        if (res.w) A.crossLineWkts++;
      }
      if (m.ch && (m.ch._crossEdge === "york_cut" || m.ch._crossEdge === "york_sweep")) {
        A.yorkerCutCount++;
        if (res.w) A.yorkerCutWkts++;
      }
      if (m.ch && m.ch._spotRep >= 1) {
        A.spotSpamCount++;
        A.spotSpamRuns += (res.r || 0);
        const streakCnt = m.ch._spotRep + 1;
        if (streakCnt > (A.maxSpotStreak.count || 0)) A.maxSpotStreak = { count: streakCnt, bowl: nm(bowl) };
      }
      if (m.ch && m.ch.noSpecLen) {
        A.nonSpecAttempts++;
        if (eff === "full" || (del === "bounce" && eff === "good")) A.nonSpecMisfires++;
      }
    }
    if (res.x === "wd" || (m.ch && m.ch.ax != null && (m.ch.ax > wideLines(m).off || m.ch.ax < wideLines(m).leg))) {
      A.wideCheeseCount++;
    }
    // === AI GAMEPLAY WATCHER & QA BOT (Real-time Invariant, Wheel Physics, AI Captaincy & Exploit Logger) ===
    const qaFlags = inn.qaFlags = inn.qaFlags || [];
    const qaBalls = inn.qaBalls = inn.qaBalls || [];
    const qaOvers = inn.qaOvers = inn.qaOvers || [];
    const pushFlag = (sev, code, msg, meta) => {
      qaFlags.push({ ov, b: inn.B, sev, code, msg, bat: nm(bat), bowl: nm(bowl), ...(meta || {}) });
      if (qaFlags.length > 120) qaFlags.shift();
    };

    // 1. Scoreboard & Cricket Math Invariants
    const sumBatR = Object.values(inn.bt || {}).reduce((s, x) => s + (x.r || 0), 0);
    const sumBowlR = Object.values(inn.bw || {}).reduce((s, x) => s + (x.r || 0), 0);
    const exR = inn.ex || 0;
    if (inn.R !== sumBatR + exR || inn.R !== sumBowlR) {
      pushFlag("BUG", "SCORE_MATH_MISMATCH", `Innings R (${inn.R}) != Batters (${sumBatR}) + Extras (${exR}) or Bowlers R (${sumBowlR})`);
    }
    const sumBatB = Object.values(inn.bt || {}).reduce((s, x) => s + (x.b || 0), 0);
    const sumBowlB = Object.values(inn.bw || {}).reduce((s, x) => s + (x.b || 0), 0);
    if (inn.B !== sumBowlB || inn.B !== sumBatB) {
      pushFlag("BUG", "BALL_COUNT_MISMATCH", `Innings B (${inn.B}) != Bowlers B (${sumBowlB}) or Batters B (${sumBatB})`);
    }
    const outCount = Object.values(inn.bt || {}).filter(x => x.out && x.out !== "ret").length;
    if (inn.W !== outCount || (inn.fow && inn.W !== inn.fow.length)) {
      pushFlag("BUG", "WICKET_COUNT_MISMATCH", `Innings W (${inn.W}) != Dismissed batters (${outCount}) or FOW (${inn.fow ? inn.fow.length : 0})`);
    }
    if (inn.st != null && inn.ns != null && inn.st === inn.ns) {
      pushFlag("BUG", "DUPLICATE_BATTER_ENDS", `Striker and Non-Striker are the same player (${nm(inn.st)})`);
    }

    // 2. Bowler Quota, Consecutive Overs & AI Captaincy Audit (checked on legal ball 1 of each over)
    const maxQBalls = quota(m) * 6;
    if (!inn.so && W.b > maxQBalls) {
      pushFlag("BUG", "BOWLER_QUOTA_EXCEEDED", `${nm(bowl)} has bowled ${W.b} balls (max quota ${maxQBalls})`);
    }
    const curOvIdx = Math.floor((inn.B - (res.x ? 0 : 1)) / 6);
    if (!res.x && inn.B % 6 === 1) {
      const prevBowler = inn.lo && curOvIdx > 0 ? inn.lo[curOvIdx - 1] : null;
      if (prevBowler != null && prevBowler === bowl) {
        pushFlag("BUG", "CONSECUTIVE_OVERS", `${nm(bowl)} bowled consecutive overs (Over ${curOvIdx} and Over ${curOvIdx + 1})`);
      }
      const N_ov = TB(m, inn) / 6, dStartOv = Math.ceil(N_ov * 0.8), ppEndOv = Math.ceil(N_ov * 0.3);
      const ovPhase = inn.so ? "death" : curOvIdx >= dStartOv ? "death" : curOvIdx < ppEndOv ? "pp" : "mid";
      const frontLeft = (inn.bx || []).filter(i => i !== prevBowler && isFrontlineBowler(i) && ((inn.bw[i] ? Math.floor(inn.bw[i].b / 6) : 0) < quota(m))).length;
      const pacerFrontLeft = (inn.bx || []).filter(i => i !== prevBowler && isFrontlineBowler(i) && !isSpin(i) && ((inn.bw[i] ? Math.floor(inn.bw[i].b / 6) : 0) < quota(m))).length;
      if (!isFrontlineBowler(bowl) && frontLeft >= 2) {
        pushFlag("WARN", "PART_TIMER_BOWLED_EARLY", `Part-timer ${nm(bowl)} (★${bowlSkill(bowl)}) bowled in Over ${curOvIdx + 1} while ${frontLeft} frontline bowlers were available`);
      }
      if (ovPhase === "death" && isSpin(bowl) && pacerFrontLeft >= 1 && bowlSkill(bowl) < 90) {
        pushFlag("WARN", "SPINNER_AT_DEATH", `Spinner ${nm(bowl)} (★${bowlSkill(bowl)}) bowled in Death Over ${curOvIdx + 1} while ${pacerFrontLeft} frontline pacer(s) had quota left`);
      }
      if (ovPhase !== "pp" && inn.fld === "att" && B.r >= 25 && batSkill(bat) >= 75) {
        pushFlag("WARN", "ATTACK_FIELD_VS_SET_BATTER", `Attacking field ('att') kept in Over ${curOvIdx + 1} against set batter ${nm(bat)} (${B.r} off ${B.b})`);
      }
      qaOvers.push({
        ov: curOvIdx + 1,
        phase: ovPhase,
        bowl: nm(bowl),
        skill: bowlSkill(bowl),
        type: isSpin(bowl) ? "SPIN" : "PACE",
        frontline: isFrontlineBowler(bowl),
        used: `${Math.floor((W.b - 1) / 6) + 1}/${quota(m)}`,
        field: inn.fld || "bal",
        score: `${inn.R}/${inn.W}`
      });
    }

    // 3. Field Restriction Legality Check
    if (Array.isArray(inn.spots) && inn.spots.length > 0) {
      const uniq = new Set(inn.spots).size;
      if (uniq !== inn.spots.length) {
        pushFlag("BUG", "DUPLICATE_FIELDER_SLOTS", `Field spots has duplicate fielder positions: [${inn.spots.join(", ")}]`);
      }
      const deepCount = inn.spots.filter(z => typeof DEEP !== "undefined" && DEEP.has(z)).length;
      if (deepCount > 5) {
        pushFlag("BUG", "TOO_MANY_DEEP_FIELDERS", `${deepCount} fielders placed on boundary (>5 allowed, fewer than 4 in ring)`);
      }
    }

    // 4. Pro Tactics Control Wheel vs. Ball Trajectory & Realism Check
    const aimAng = m.ch && m.ch.wAim != null ? m.ch.wAim : (m.ch && m.ch.wang != null ? m.ch.wang : null);
    let angDelta = null;
    if (!res.x && !res.w && aimAng != null && res.ang != null && (res.r || 0) > 0 && finalShot !== "def" && finalShot !== "leave") {
      const rawDiff = Math.abs(((aimAng - res.ang + 540) % 360) - 180);
      angDelta = Math.round(rawDiff);
      if (angDelta > 55) {
        const edgeWhy = (m.ch && m.ch._crossEdge) ? `cross-line/yorker penalty (${m.ch._crossEdge})` : res.kp ? "keeper/slip edge" : "thick/leading edge";
        if (m.ch && (m.ch._crossEdge || res.kp || Math.abs(m.ch.wErr || 0) >= 7)) {
          pushFlag("INFO", "SHOT_EDGE_DEFLECTION", `Aimed ${aimAng}° (${m.ch.shot || finalShot}) -> went ${res.ang}° (${finalShot}) due to ${edgeWhy}`);
        } else {
          pushFlag("WARN", "WHEEL_DIRECTION_DRIFT", `Aimed ${aimAng}° (${m.ch.shot || finalShot}) but ball went ${res.ang}° (${finalShot}), Δ=${angDelta}°`);
        }
      }
    }
    if (!res.x && !res.w && (res.r || 0) >= 4) {
      if (finalZone === "york" && (finalShot === "cut" || finalShot === "late_cut" || finalShot === "pull" || finalShot === "hook")) {
        pushFlag("WARN", "UNREALISTIC_YORKER_CUT_BOUNDARY", `${nm(bat)} hit ${finalShot} for ${res.r} off a Yorker`);
      }
      if ((m.ch && m.ch.ax != null && m.ch.ax > 0.24) && (finalShot === "sweep" || finalShot === "slog_sweep" || finalShot === "pull" || finalShot === "hook") && res.r >= 6) {
        pushFlag("WARN", "WIDE_OFF_ACROSS_LINE_SIX", `${nm(bat)} hit across-the-line ${finalShot} for 6 off wide outside-off delivery (ax=${Number(m.ch.ax).toFixed(2)})`);
      }
    }

    // 5. Exploit / Cheat Detection Events
    if (!res.x && m.ch) {
      if (m.ch._batShExactRep >= 2) {
        pushFlag("EXPLOIT", "SHOT_SPAM_STREAK", `${nm(bat)} repeated '${finalShot}' ${m.ch._batShExactRep + 1} balls in a row (anti-spam active)`);
      }
      if (m.ch._spotRep >= 2) {
        pushFlag("EXPLOIT", "BOWL_SPOT_SPAM", `${nm(bowl)} pitched ${m.ch._spotRep + 1} balls in the exact same spot (${finalLn}/${finalZone || eff})`);
      }
      if (m.ch._crossEdge) {
        pushFlag("EXPLOIT", "UNREALISTIC_SHOT_ATTEMPT", `${nm(bat)} attempted unrealistic shot (${m.ch._crossEdge}: ${finalShot} vs ${finalLn}/${finalZone || eff}) -> ${res.w ? "OUT" : (res.r || 0) + " runs"}`);
      }
      if (m.ch._legLineRep >= 2) {
        pushFlag("EXPLOIT", "LEG_LINE_SPAM", `${nm(bowl)} bowled ${m.ch._legLineRep + 1} consecutive balls on the leg-stump/pads line (ax=${Number(m.ch.ax || 0).toFixed(2)}, anti-spam boost active)`);
      }
      if (m.ch.noSpecLen) {
        const specAttempt = (m.ch.ay != null && m.ch.ay < 0.18) ? "YORKER" : (m.ch.ay != null && m.ch.ay >= 0.58) ? "BOUNCER" : del.toUpperCase();
        pushFlag("NOTE", "OFF_ARSENAL", `${nm(bowl)} tried a ${specAttempt.toLowerCase()} (not one of his specialities) -> ${eff === specAttempt.toLowerCase() || (specAttempt === "BOUNCER" && eff === "bounce") ? "landed it" : "it came out as a " + String(finalZone || eff).toLowerCase() + " ball"}`); /* v364: allowed, just harder to land: it is a coaching note, not an exploit */
      }
    }
    if (res.x === "wd" && m.ch && m.ch.ax != null && (m.ch.ax > wideLines(m).offOut || m.ch.ax < wideLines(m).legOut)) {
      pushFlag("EXPLOIT", "WIDE_TRAMLINE_CHEESE", `${nm(bowl)} bowled wide-line trap (ax=${Number(m.ch.ax).toFixed(2)}) -> called Wide`);
    }
    if (res.x === "nb" && m.ch && m.ch._thirdBouncer) {
      pushFlag("EXPLOIT", "THIRD_BOUNCER_NO_BALL", `${nm(bowl)} bowled a 3rd short ball / bouncer in the same over (ay=${m.ch.ay != null ? Number(m.ch.ay).toFixed(2) : "short"}) -> called No-Ball + Free Hit`);
    }

    // 6. Record Ball-by-Ball Blackbox Entry
    qaBalls.push({
      ov,
      bat: nm(bat),
      batSk: batSkill(bat),
      bowl: nm(bowl),
      bowlSk: bowlSkill(bowl),
      sp: isSpin(bowl) ? 1 : 0,
      del,
      eff,
      ln: finalLn,
      zone: finalZone || eff,
      ax: m.ch && m.ch.ax != null ? +Number(m.ch.ax).toFixed(2) : null,
      ay: m.ch && m.ch.ay != null ? +Number(m.ch.ay).toFixed(2) : null,
      stance: m.ch && m.ch.stance != null ? +Number(m.ch.stance).toFixed(2) : 0,
      pwr: (m.ch && m.ch.pwr) || intent,
      aimAng,
      outAng: (res.ang != null && !res.kp) ? Math.round(res.ang) : null,
      angDelta,
      rawShot: (m.ch && m.ch.shot) || "",
      finalShot: (res.shot === "Leave" || (m.ch && m.ch.pwr === "leave")) ? "leave" : finalShot,
      out: res.x ? res.x.toUpperCase() : res.w ? `W(${res.hk})` : String(res.r || 0),
      cross: (m.ch && m.ch._crossEdge) || "",
      fld: inn.fld || "bal"
    });
    if (qaBalls.length > 125) qaBalls.shift();
  }
  if (m.nets) { try { if (res.w) m.nets.out = bat; netsRecord(m, inn, res, bat, bowl); } catch (e) { } }
  const dpN = (res.r || 0) >= 4 || !!(res.w && /caught at (long|deep|third|fine|cow)/i.test(m.com[0] && m.com[0].t || ""));
  try { mindBall(m, inn, bat, bowl, res, m.ch && m.ch.ay, m.ch && m.ch.ax, res.ang); res.md = [moodFace(m, inn, bat, true), moodFace(m, inn, bowl, false)]; } catch (e) { }
  try { offerRun(m, inn, res, bat, bowl); } catch (e) { m.rnq = null; }
  m.last = { ...res, tm: m.ch && m.ch.tm, bp: m.ch && m.ch._ph && !m.ch._ph.miss ? [Math.round(m.ch._ph.sp * 10) / 10, Math.round(m.ch._ph.up), Math.round((m.ch._ph.d || 0) * 10) / 10, Math.round((m.ch._ph.T || 0) * 100) / 100] : undefined, cf: condF(m, inn), fw: m.ch.foot || undefined, fwr: m.ch._fwRead || undefined, userAng: m.ch.wang != null ? m.ch.wang : undefined, aimErr: m.ch.wErr != null ? m.ch.wErr : undefined, aimPos: m.ch.wAim != null && m.ch.wErr != null ? posName(m.ch.wAim, dpN) : undefined, hitPos: m.ch.wErr != null && res.ang != null ? posName(res.ang, dpN) : undefined, kph, fh: fh ? 1 : 0, ln: finalLn, sw: m.ch.sw || (m.ch.line === "off" ? "out" : "in"), bside: m.ch.bside || "otw", vtype: m.ch.vtype || del, ax: m.ch.ax != null ? m.ch.ax : undefined, ay: m.ch.ay != null ? m.ch.ay : undefined, tshot: finalShot, why: why.slice(0, 4), sp: m.sp || 1, bat, ns: inn.ns, bowl, int: intent, del, full: eff === "full", fld: inn.fld, ab: !!m.ch.autoBat, aw: !!m.ch.autoBowl, so: !!inn.so, n: m.n, ov: `${Math.floor(inn.B / 6)}.${inn.B % 6}`, stc: stc };
  ask(m, "pause", now, m.fast ? (res.w ? 1900 : res.r >= 4 ? 1500 : 900) : res.rvq ? 18500 : (res.w ? 9600 : res.r >= 6 ? 8600 : res.r >= 4 ? 8200 : res.x ? 4200 : res.r === 3 ? 10400 : res.r === 2 ? 8900 : res.r === 1 ? 7300 : 5800) + (res.rvr ? (m.introW ? 9500 : 2600) : 0) + (m.introW && res.w ? 3500 + (res.hk === "runout" ? 10500 : 0) : 0)); // time to see the ball arrive in 3D; sixes and wickets get a little longer; a DRS window when a person can review
}


/* ---------- skill mode: bowler aims + taps an accuracy meter, batter swipes with timing ---------- */
const SK_PACE = ["fast", "slow", "swing", "cseam", "knuckle", "sbounce"], SK_SPIN = ["stock", "flight", "arm", "googly", "carrom"], SK_PRE = 2200, SK_VAR = { knuckle: 2, sbounce: 2, carrom: 2 };
const SK_T = { fast: 1.12, swing: 1.2, cseam: 1.16, slow: 1.48, knuckle: 1.55, sbounce: 1.5, stock: 1.45, flight: 1.65, arm: 1.3, googly: 1.45, carrom: 1.3 }; // slowed down so there is time to aim
const SK_NAME = { fast: "quick one", swing: "swinging delivery", cseam: "cross-seamer", slow: "slower ball", knuckle: "knuckle ball", sbounce: "slower bouncer", stock: "stock ball", flight: "flighted ball", arm: "arm ball", googly: "googly", carrom: "carrom ball" };
const footFor = z => z === "short" || z === "bouncer" ? "b" : "f"; // the right foot for each length
const energy = (inn, b) => { inn.en = inn.en || {}; if (inn.en[b] == null) inn.en[b] = 1; return inn.en[b]; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
/* v363 footwork: front foot / back foot / down the track changes the length the batter actually meets.
   Back foot to a good length gives time to punch, cut or pull; back foot to a full ball gets him stuck in the crease (lbw, bowled).
   Front foot smothers the full and good balls; a short ball on the front foot comes on to him quicker. Down the track turns a good length into a
   half-volley, but a ball dragged short leaves him stranded (stumped, caught in the deep). 0 = no slide: the game uses the natural foot. */
const footOf = v => { const f = Math.round(Number(v)); return f === -1 || f === 1 || f === 2 ? f : 0; };
function fwAy(ay, ft, sp) {
  if (ay == null || !isFinite(ay) || !ft) return ay;
  const sh = sp ? .46 : .6, lo = sp ? .18 : .16, hi = sp ? .56 : .92;
  if (ft === -1) return ay >= (sp ? .30 : .35) ? Math.min(hi, ay + .12) : Math.max(.02, ay - .08);
  if (ft === 1) return ay < lo ? ay : (ay < sh ? Math.max(lo, ay - .10) : Math.min(hi, ay + .05));
  if (ft === 2) return ay < lo ? ay : (ay < sh ? Math.max(lo, ay - (sp ? .22 : .18)) : Math.min(hi, ay + .10));
  return ay;
}
/* the wrong foot for the length he actually got: back foot to a full one, front foot / down the track to a short one */
function footCap(ft, ay, sp) {
  if (!ft || ay == null || !isFinite(ay)) return 2;
  const full = ay < (sp ? .30 : .35), short = ay >= (sp ? .46 : .58);
  if (ft === -1 && full) return ay < (sp ? .16 : .15) ? -1 : 0;
  if (ft >= 1 && short) return ft === 2 ? -1 : (sp ? 1 : 0);
  return 2;
}
/* ===== v370 PLAYER MIND =====
   Every player remembers, across every match played on this server (saved with the brain):
   - DUEL: batter vs bowler  [balls, runs, wickets]
   - WKM:  how each batter fares by delivery zone (pace/spin x length x line) [balls, runs, wickets] -> his learnt weak spot
   - PAT:  where each batter scores his runs (field region) [runs]
   In a match he also carries a MOOD (-1 nervy .. +1 buzzing) that boundaries, dots, wickets and milestones move.
   The memory changes DECISIONS (where the AI bowls and fields) and what people see; it never secretly loads the dice. */
let DUEL = {}, DUEL_NEW = {}, WKM = {}, WKM_NEW = {}, PAT = {}, PAT_NEW = {}, PAIR = {}, PAIR_NEW = {}; /* PAIR: batting partners [balls together, runs] -> chemistry */
const pairKey = (a, b) => a < b ? a + "_" + b : b + "_" + a, chemOf = (a, b) => a == null || b == null ? 0 : Math.min(1, ((PAIR[pairKey(a, b)] || [0])[0]) / 300);
const mAdd = (o, k, a) => { const e = o[k] || (o[k] = a.map(() => 0)); for (let q = 0; q < a.length; q++) e[q] += a[q]; };
const MZ_Y = { P: { y: .10, f: .25, g: .46, s: .72 }, S: { y: .12, f: .23, g: .38, s: .50 } }, MZ_X = { o: .28, m: 0, l: -.2 };
const MZ_LAB = { y: "yorker", f: "full ball", g: "good length", s: "short ball" };
function mindZone(sp, ay, ax) {
  const L = ay == null || !isFinite(ay) ? "g" : sp ? (ay < .16 ? "y" : ay < .30 ? "f" : ay < .46 ? "g" : "s") : (ay < .15 ? "y" : ay < .35 ? "f" : ay < .6 ? "g" : "s");
  const X = ax == null || !isFinite(ax) ? "m" : ax > .14 ? "o" : ax < -.14 ? "l" : "m";
  return (sp ? "S" : "P") + L + X;
}
const mzLabel = z => { const l = z[1], x = z[2]; return x === "o" ? (l === "y" ? "wide yorker" : l === "s" ? "short ball outside off" : MZ_LAB[l] + " outside off") : x === "l" ? (l === "s" ? "short ball at the body" : l === "y" ? "yorker on the toes" : MZ_LAB[l] + " on the pads") : MZ_LAB[l]; };
const regOfAng = a => { if (a == null || !isFinite(a)) return null; for (const g in REG) if (inReg(a, REG[g][0], REG[g][1])) return g; return null; };
/* his weakest zone against this kind of bowling (needs enough balls to be sure) */
function mindWeak(bat, sp) {
  const pre = bat + "_" + (sp ? "S" : "P"); let tb = 0, tr = 0, tw = 0; const rows = [];
  for (const L of "yfgs") for (const X of "oml") { const e = WKM[pre + L + X]; if (!e) continue; tb += e[0]; tr += e[1]; tw += e[2]; if (e[0] >= 8) rows.push([L + X, e]); }
  if (tb < 30 || !rows.length) return null;
  const val = e => (e[2] + tw / tb * 6) / (e[0] + 6) * 22 - (e[1] + tr / tb * 6) / (e[0] + 6); /* wicket value minus runs, shrunk towards his average */
  const avg = tw / tb * 22 - tr / tb; let best = null;
  for (const [z, e] of rows) { const v = val(e); if (!best || v > best.v) best = { z: (sp ? "S" : "P") + z, v, e }; }
  if (!best || best.v < avg + .25) return null;
  return { z: best.z, c: clamp((best.v - avg) / 1.2, 0, 1), lab: mzLabel(best.z), ay: MZ_Y[sp ? "S" : "P"][best.z[1]], ax: MZ_X[best.z[2]], b: best.e[0], w: best.e[2] };
}
let REAL_DUEL = {}; try { REAL_DUEL = require("./ipl_duels.json"); } catch (e) {} /* v611: real batter v bowler numbers, IPL 2008-26: [balls, runs, wickets] */
const duelOf = (bat, bowl) => DUEL[bat + "_" + bowl] || null;
/* the in-match mood of a player: -1 .. 1 */
const moodOf = (inn, i) => (inn && inn.md && inn.md[i]) || 0;
function moodAdd(inn, i, d) { if (i == null) return; inn.md = inn.md || {}; inn.md[i] = +clamp((inn.md[i] || 0) + d, -1, 1).toFixed(3); }
function moodFace(m, inn, i, batting) {
  const v = moodOf(inn, i);
  if (batting && m.tgt && inn === cur(m)) { const left = TB(m, inn) - inn.B, rrr = (m.tgt - inn.R) / Math.max(1, left) * 6; if (left <= 30 && rrr >= 11 && v < .4) return "😤"; }
  return v >= .55 ? "😎" : v >= .2 ? "🙂" : v <= -.5 ? "😰" : v <= -.2 ? "😬" : "";
}
function mindBall(m, inn, bat, bowl, res, ay, ax, ang) {
  if (!inn || bat == null || bowl == null || !P[bat] || !P[bowl] || res.x) return;
  inn.md = inn.md || {};
  for (const k in inn.md) inn.md[k] = +(inn.md[k] * .985).toFixed(3); /* moods drift back to calm */
  const r = res.w ? 0 : (res.r || 0), w = res.w && res.hk !== "runout" ? 1 : 0, sp = isSpin(bowl);
  const B = inn.bt[bat] || {};
  if (w) { moodAdd(inn, bowl, .4); }
  else {
    moodAdd(inn, bat, r >= 6 ? .26 : r >= 4 ? .17 : r >= 1 ? .03 : -.06); moodAdd(inn, bowl, r >= 6 ? -.18 : r >= 4 ? -.11 : r === 0 ? .04 : -.01);
    if (B.r >= 50 && B.r - r < 50) moodAdd(inn, bat, .3); if (B.r >= 100 && B.r - r < 100) moodAdd(inn, bat, .3);
  }
  if (res.bt || res.ed) moodAdd(inn, bat, -.08); /* beaten / edged */
  if (m.nets) return; /* practice does not go into the memory */
  const dk = bat + "_" + bowl; mAdd(DUEL, dk, [1, r, w]); mAdd(DUEL_NEW, dk, [1, r, w]);
  const zk = bat + "_" + mindZone(sp, ay, ax); mAdd(WKM, zk, [1, r, w]); mAdd(WKM_NEW, zk, [1, r, w]);
  if (r >= 1) { const g = regOfAng(ang); if (g) { mAdd(PAT, bat + "_" + g, [r]); mAdd(PAT_NEW, bat + "_" + g, [r]); } }
  if (inn.ns != null && P[inn.ns]) { const pk = pairKey(bat, inn.ns); mAdd(PAIR, pk, [1, r]); mAdd(PAIR_NEW, pk, [1, r]); }
  /* what this match taught them (shown after the match) */
  m.lrn = m.lrn || {};
  if (w) { const k = "z" + bat + mindZone(sp, ay, ax); m.lrn[k] = (m.lrn[k] || 0) + 1; const kd = "d" + bowl + "_" + bat; m.lrn[kd] = (m.lrn[kd] || 0) + 1; }
}
/* v371 neural expected-runs model (NB): features of a batting situation. Trained offline on simulated innings (see nbtrain.cjs); the weights live in NB_W. */
function remBowlInfo(m, inn) {
  const bx = (inn && inn.bx) || (m.xi && m.xi[inn.bowl]) || [], q = quota(m), ovLeft = Math.max(1, Math.ceil((TB(m, inn) - inn.B) / 6));
  const pool = [];
  for (const i of bx) {
    if (!P[i]) continue;
    const used = inn.bw && inn.bw[i] ? Math.floor(inn.bw[i].b / 6) : 0, rem = Math.max(0, q - used);
    if (rem > 0) pool.push({ rem, sk: bowlSkill(i), sp: isSpin(i) });
  }
  pool.sort((a, b) => b.sk - a.sk);
  let need = ovLeft, sumSk = 0, spinOv = 0, got = 0;
  for (const p of pool) {
    const take = Math.min(need, p.rem);
    if (take <= 0) break;
    sumSk += p.sk * take; if (p.sp) spinOv += take; got += take; need -= take;
  }
  return { avgSk: got ? sumSk / got : 75, spinShare: got ? spinOv / got : 0.35 };
}
function nbFeat(m, inn, wOverride) {
  const tb = TB(m, inn), left = Math.max(0, tb - inn.B), out1 = wOverride != null && wOverride > inn.W, W = out1 ? wOverride : inn.W, wl = Math.max(0, inn.xi.length - 1 - W);
  const yet = (inn.yet || []).filter(i => P[i]), inc = out1 ? yet[0] : null, rest = out1 ? yet.slice(1) : yet; /* if the striker goes, the next man in comes in and the rest wait */
  const st = inn.st, ns = inn.ns, Bs = st != null && inn.bt[st] ? inn.bt[st] : { b: 0, r: 0 }, Bn = ns != null && inn.bt[ns] ? inn.bt[ns] : { b: 0, r: 0 };
  const sStr = out1 ? (inc != null ? batSkill(inc) : 50) : (st != null ? batSkill(st) : 60), sSet = out1 ? 0 : Bs.b, nStr = ns != null ? batSkill(ns) : 60;
  const depth = rest.slice(0, Math.max(0, wl - 1)).reduce((a, i) => a + Math.max(0, batSkill(i) - 45) / 40, 0); /* total batting still to come */
  const pt = m.pitch || "bal";
  const crr = inn.B ? (inn.R / inn.B * 6) : 8;
  const chGap = chase(m) && m.tgt ? clamp(((m.tgt - inn.R) / Math.max(1, left) * 6 - crr) / 8, -1, 1) : 0;
  const bow = inn.bow, bSk = bow != null ? bowlSkill(bow) : 75;
  const lhDiff = (st != null && bow != null && STY(st) && STY(bow) && !!STY(st).lh !== !!STY(bow).lh) ? 1 : 0;
  return { R: inn.R, x: [left / 120, tb / 120, left / Math.max(1, tb), W / 10, wl / 10, (sStr - 75) / 15, Math.min(sSet, 40) / 40, (nStr - 75) / 15, Math.min(Bn.b, 40) / 40, depth / 5,
    pt === "flat" ? 1 : 0, pt === "green" ? 1 : 0, pt === "dry" || pt === "slow" ? 1 : 0, crr / 10,
    (m.dew && m.cur % 2 === 1) ? 1 : 0, m.cloud ? 1 : 0, chGap, lhDiff, (bSk - 75) / 15, (bow != null && isSpin(bow)) ? 1 : 0,
    st != null ? moodOf(inn, st) : 0, bow != null ? moodOf(inn, bow) : 0,
    (remBowlInfo(m, inn).avgSk - 75) / 15, remBowlInfo(m, inn).spinShare] };
}
/* trained on 466,000 situations from 3,000 simulated matches (14 inputs -> 16 tanh -> runs still to come). A/B over 320 T20s vs the old smart AI: wins 54-56%, about 0.3 runs an over cheaper. In 10-over tests it was level with the old AI; switched on from 2 overs anyway (owner's call) to see how it plays. */
let NB_W = {"W1":[[0.5942,1.008,-0.9641,-1.2493,0.6482,0.0768,0.2588,0.0884,0.2197,0.4798,-0.0537,-0.0693,-0.0373,-0.7478],[0.0054,0.023,0.0094,-0.0743,0.0063,0.0108,0.0094,-0.0072,-0.0445,0.0326,-0.1055,-0.0745,-0.0886,0.0698],[1.7704,-0.1021,0.7879,1.1754,-0.4225,-0.1315,-0.1538,-0.1353,-0.1393,-0.4611,-0.1375,0.0116,-0.013,0.3512],[-1.8833,-0.1945,-0.5052,1.1343,1.1493,-0.5127,-0.8634,-0.5314,-0.6352,-1.1378,0.2888,-0.1351,0.0521,-0.4482],[-0.089,0.0357,0.0699,-0.1517,-0.0455,0.0264,-0.0599,-0.0041,-0.0063,-0.0059,-0.1373,-0.0652,-0.0858,0.0359],[-0.0139,-0.0756,0.0199,0.1519,0.0027,0.0458,-0.0602,0.0727,0.013,-0.0071,-0.075,-0.0215,-0.0081,0.0351],[-1.4149,-0.3605,-0.3344,0.8873,0.5604,-0.2437,-0.5481,-0.2049,-0.5504,-0.0719,0.4423,0.094,-0.1513,0.3156],[0.2281,0.6802,-0.0711,1.1983,-1.006,-0.3933,-0.2549,-0.3867,-0.2733,-0.8688,-0.2338,0.2426,0.3254,0.4119],[1.4309,-0.3433,0.2285,-1.4035,-0.9079,0.1477,-0.1495,0.241,-0.2092,0.4259,0.0462,0.5029,-0.034,0.0516],[1.0164,0.2314,-0.3906,-1.1282,-1.1828,0.0304,0.162,0.0547,0.1825,0.4595,0.5666,-0.3524,-0.041,0.4556],[-0.4352,0.2231,0.2462,-0.1716,0.2019,-0.0161,-0.1005,-0.0613,-0.0205,-0.1171,-0.1176,-0.0131,-0.0769,-0.0835],[-0.2745,-0.9434,1.091,-0.1538,-0.1267,0.0607,-0.4673,0.0157,-0.4695,0.4335,0.0656,0.2696,0.1951,1.0149],[0.1683,0.0097,-0.0119,0.2646,-0.2604,-0.0355,0.0778,-0.0146,0.039,0.2945,0.0164,0.0352,0.0852,0.0756],[-0.1262,0.0968,-0.0098,-0.0553,0.2142,-0.0538,-0.1344,-0.0352,-0.0549,-0.0857,-0.1046,-0.0506,-0.0337,-0.0503],[-0.6759,0.2855,-0.2632,1.4596,0.7066,-0.3489,0.7672,-0.2898,1.0398,-0.6823,-0.3575,0.3169,0.5073,0.8379],[-1.3834,-1.1355,-0.9253,1.2671,-0.2953,-0.1588,0.0667,-0.11,0.2659,0.4948,0.3736,-0.1852,-0.1333,1.8895]],"b1":[0.0592,-0.0554,-0.2957,1.1931,0.0598,-0.066,0.525,-0.1139,-0.9215,-1.1028,0.0441,-0.0984,-0.2398,0.0689,0.7062,0.4156],"W2":[0.32,0.0166,0.5975,0.064,0.0113,-0.0077,-0.2323,-0.1548,0.224,0.3018,0.0017,0.1765,0.0032,-0.003,-0.1912,0.1256],"b2":0.648};
const NB_OPT = { lam: true, look: true }; /* test switches */
let NBB_W = null; /* v390: co-evolving Neural Batting Brain (14 -> 16 tanh -> expected runs remaining) */
function nbBatRuns(m, inn, wOverride) {
  const f = nbFeat(m, inn, wOverride);
  const wt = (m.nbbW && m.nbbW[inn.bat]) || NBB_W || NB_W;
  const y = nbRun(f.x, wt);
  return y == null ? null : Math.max(0, y * 100);
}
/* v406: average bowling skill of the overs the fielding side still has to bowl (genuine bowlers only, excluding the man bowling now) */
function restBowlSkill(m, inn) {
  const q = quota(m), xi = (m.xi && m.xi[inn.bowl]) || []; let sum = 0, n = 0;
  for (const i of xi) { if (i === inn.bow) continue; const sk = bowlSkill(i); if (sk < 50) continue; const r = Math.max(0, q - (inn.bw[i] ? Math.floor(inn.bw[i].b / 6) : 0)); sum += sk * r; n += r; }
  return n ? sum / n : null;
}
function nbBatWicketVal(m, inn) {
  const r0 = nbBatRuns(m, inn, null), r1 = nbBatRuns(m, inn, inn.W + 1);
  if (r0 == null || r1 == null) return 9.5;
  return clamp(r0 - r1, 3.0, 26.0);
}
function nbBatPick(m, inn, fallback) {
  if (m.standIn && m.standIn[inn.bat]) return fallback;
  if (!NBB_W && !(m.nbbW && m.nbbW[inn.bat])) return fallback;
  if (inn.st == null || inn.bow == null) return fallback;
  const wv = nbBatWicketVal(m, inn);
  const left = Math.max(1, TB(m, inn) - inn.B);
  const ch = chase(m), rrr = ch ? (m.tgt - inn.R) / left * 6 : 0;
  // Scale neural sharpness by batter skill so top batters play crisp EV cricket while tailenders stay human
  const bsk = effBatRating(m, inn, inn.st), sharp = clamp((bsk - 45) / 45, 0.25, 1.0);
  if (rnd() > 0.35 + sharp * 0.65) return fallback;
  const del = isSpin(inn.bow) ? "stock" : "good";
  /* v406: chase urgency, but with judgement: (a) a brand-new batter gets his eye in, (b) an elite bowler is seen off unless it is
     the last three overs, (c) the planner knows what bowling is still to come - if the overs left are weaker than this bowler, wait
     and score off them; if this is the weak link and the stars still have overs left, THIS is the over to attack. */
  let urg = ch && rrr > 9.5 ? Math.min(0.45, (rrr - 9.5) * 0.06) : 0;
  const late = left <= 18, nowSk = bowlSkill(inn.bow), rest = restBowlSkill(m, inn), fresh = inn.bt[inn.st] && inn.bt[inn.st].b < 4;
  { const wl = inn.xi.length - 1 - inn.W; urg *= wl >= 6 ? 1 : wl >= 4 ? 0.75 : 0.5; } /* v406: urgency shrinks when wickets have just tumbled */
  if (!late) {
    if (fresh) urg *= 0.4;
    if (nowSk >= 90) urg *= 0.5;
    if (rest != null) { const gap = rest - nowSk; urg = clamp(urg + clamp(gap, -12, 12) * 0.012, 0, 0.45); }
  }
  let best = fallback, bestEv = -1e9;
  for (const it of INTENTS) {
    const pr = ballProbs(m, inn, inn.st, inn.bow, it, del, del, "off");
    const eR = Array.isArray(pr) ? ((pr[1] || 0) + (pr[2] || 0) * 2 + (pr[3] || 0) * 3 + (pr[4] || 0) * 4 + (pr[5] || 0) * 6) : ((pr[1] || 0) + (pr[2] || 0) * 2 + (pr[3] || 0) * 3 + (pr[4] || 0) * 4 + (pr[6] || 0) * 6);
    const wP = Array.isArray(pr) ? (pr[6] || 0) : (pr.w || 0);
    // Chase urgency: when RRR climbs above 9.5, slightly discount wicket penalty & reward boundary pace
    const ev = eR * (1 + urg) - wP * wv * (1 - urg * 0.65);
    if (ev > bestEv) { bestEv = ev; best = it; }
  }
  return best;
}
function nbRun(x, Wt) { const NW = Wt || NB_W; if (!NW) return null; const { W1, b1, W2, b2 } = NW, H = b1.length; let y = b2; for (let j = 0; j < H; j++) { let a = b1[j]; const r = W1[j], n = Math.min(x.length, r.length); for (let i = 0; i < n; i++) a += r[i] * x[i]; y += W2[j] * Math.tanh(a); } return y; }
/* expected runs still to come for the batting side (per 120 balls scale -> runs) */
function nbRuns(m, inn, wOverride) { const f = nbFeat(m, inn, wOverride); const y = nbRun(f.x, m.nbW && m.nbW[inn.bowl]); /* m.nbW: a test brain for one side (self-training head-to-heads) */ return y == null ? null : Math.max(0, y * 100); }
/* what a wicket is worth in runs right now (learned); falls back to the old flat 9 */
function nbWicketVal(m, inn) { if ((m.standIn && m.standIn[inn.bowl]) || !NB_W || inn.W >= inn.xi.length - 1) return 9; const a = nbRuns(m, inn), b = nbRuns(m, inn, inn.W + 1); if (a == null || b == null) return 9; return clamp(a - b, 2, 60); }
/* ============ v407 WIN-PROBABILITY VALUE BRAIN (WP_W) ============
   Trained on match win (1) / loss (0) across both innings (28 -> 24 tanh -> 1 sigmoid).
   Default switch WP_BAT_ON is OFF (shadow mode only, logging differences vs current brain). */
let WP_W = null;
let WP_BAT_ON = process.env.WP_BAT_ON === "1"; /* OFF by default! */
let WP_SHADOW = [];
const WP_FEAT_N = 30;
function wpBatFeat(m, inn, opts) {
  const o = opts || {}, dR = o.dR || 0, dW = o.dW || 0, dB = o.dB || 0;
  const tb = Math.max(6, TB(m, inn)), B = Math.min(tb, inn.B + dB), left = Math.max(0, tb - B);
  const R = inn.R + dR, W = Math.min(10, inn.W + dW), wl = Math.max(0, inn.xi.length - 1 - W);
  const ch = chase(m) && m.tgt > 0 ? 1 : 0;
  const yet = (inn.yet || []).filter(i => P[i]), out1 = dW > 0, inc = out1 ? yet[0] : null, rest = out1 ? yet.slice(1) : yet;
  const st = inn.st, ns = inn.ns, Bs = st != null && inn.bt[st] ? inn.bt[st] : { b: 0, r: 0 };
  const sStr = out1 ? (inc != null ? batSkill(inc) : 50) : (st != null ? effBatRating(m, inn, st) : 65);
  const sSet = out1 ? 0 : (Bs.b + dB), nStr = ns != null ? batSkill(ns) : 60;
  const depth = rest.slice(0, Math.max(0, wl - 1)).reduce((a, i) => a + Math.max(0, batSkill(i) - 45) / 40, 0);
  const crr = B > 0 ? (R / B * 6) : 8;
  const need = ch ? Math.max(0, m.tgt - R) : 0;
  const rpbNeed = ch ? clamp(need / Math.max(1, left), 0, 3) / 3 : 0;
  const rrr = ch ? (need / Math.max(1, left) * 6) : 0;
  const chGap = ch ? clamp((rrr - crr) / 8, -1, 1) : 0;
  const parPerOv = (m.pitch === "flat" ? 10.2 : m.pitch === "green" ? 8.0 : (m.pitch === "dry" || m.pitch === "slow") ? 8.4 : 9.0);
  const parNow = Math.max(1, (B / 6) * parPerOv);
  const scorePar = ch ? clamp(R / Math.max(1, m.tgt), 0, 1.2) : clamp((R / parNow) - 1, -1, 1);
  const bow = inn.bow, bSk = bow != null ? effBowlRating(m, inn, bow) : 75;
  const rb = remBowlInfo(m, inn);
  const pt = m.pitch || "bal", fld = inn.fld || "bal";
  const dewNow = (m.dew && m.cur % 2 === 1) ? 1 : 0;
  const lhDiff = (st != null && bow != null && STY(st) && STY(bow) && !!STY(st).lh !== !!STY(bow).lh) ? 1 : 0;
  return [
    ch, clamp(left / 60, 0, 2), clamp(tb / 60, 0, 2), left / tb, W / 10, wl / 10,
    rpbNeed, chGap, scorePar, clamp(crr / 12, 0, 2),
    (sStr - 75) / 15, Math.min(sSet, 25) / 25, (nStr - 75) / 15, depth / 5,
    (bSk - 75) / 15, (bow != null && isSpin(bow)) ? 1 : 0,
    (rb.avgSk - 75) / 15, rb.spinShare,
    pt === "flat" ? 1 : 0, pt === "green" ? 1 : 0, (pt === "dry" || pt === "slow") ? 1 : 0,
    dewNow, m.cloud ? 1 : 0,
    fld === "att" ? 1 : 0, fld === "def" ? 1 : 0, fld === "death" ? 1 : 0,
    st != null ? moodOf(inn, st) : 0, lhDiff,
    ...(() => {
      if (out1 || st == null) return [0, 0];
      const pfx = st + ":", ihB = (inn.ih || []).filter(x => x.startsWith(pfx)).map(x => x.slice(pfx.length));
      if (o.nextIt) ihB.push(o.nextIt);
      let hs = 0; for (let k = ihB.length - 1; k >= 0 && ihB[k] === "hard"; k--) hs++;
      const h4 = ihB.slice(-4).filter(x => x === "hard").length;
      return [Math.min(hs, 3) / 3, h4 / 4];
    })()
  ];
}
function wpBatLogit(x, wt) {
  const W = wt || WP_W; if (!W || !W.W1) return 0;
  const { W1, b1, W2, b2 } = W, H = b1.length; let z = b2;
  for (let j = 0; j < H; j++) {
    let a = b1[j]; const r = W1[j], n = Math.min(x.length, r.length);
    for (let i = 0; i < n; i++) a += r[i] * x[i];
    z += W2[j] * Math.tanh(a);
  }
  return clamp(z, -6, 6);
}
function wpBatRun(x, wt) {
  return 1 / (1 + Math.exp(-wpBatLogit(x, wt)));
}
function wpNextVal(m, inn, dR, dW, wt, nextIt) {
  const tb = TB(m, inn), left1 = Math.max(0, tb - (inn.B + 1)), R1 = inn.R + dR, W1 = inn.W + dW, ch = chase(m) && m.tgt > 0;
  if (ch) {
    if (R1 >= m.tgt) return 6.0;
    if (W1 >= inn.xi.length - 1 || left1 <= 0) return R1 === m.tgt - 1 ? 0.0 : -6.0;
  }
  return wpBatLogit(wpBatFeat(m, inn, { dR, dW, dB: 1, nextIt }), wt);
}
function wpBatPick(m, inn, opts) {
  const o = opts || {}, wt = o.wt || WP_W;
  if (!wt || inn.st == null || inn.bow == null) return null;
  if (inn.fh) return "hard";
  const left = Math.max(1, TB(m, inn) - inn.B);
  const sk = batSkill(inn.st), nsSk = inn.ns != null ? batSkill(inn.ns) : 0;
  const bFaced = (inn.bt && inn.bt[inn.st] && inn.bt[inn.st].b) || 0;
  // Minimal realism guards: (1) tail-ender protection, (2) new batter not slogging ball 1
  const isTail = sk < 52 && (nsSk >= 70 || nsSk - sk >= 22) && left > 6;
  const noSlogBall1 = bFaced === 0 && left > 12;
  const allowed = INTENTS.filter(it => !((isTail || noSlogBall1) && it === "hard"));
  // 8% random exploration in self-play training
  if (m.wpExplore && rnd() < m.wpExplore) return allowed[Math.floor(rnd() * allowed.length)];
  const del = isSpin(inn.bow) ? "stock" : "good";
  const scored = [];
  for (const it of allowed) {
    const pr = ballProbs(m, inn, inn.st, inn.bow, it, del, del, "off");
    const p0 = pr.d || 0, p1 = pr[1] || 0, p2 = pr[2] || 0, p3 = pr[3] || 0, p4 = pr[4] || 0, p6 = pr[6] || 0, pw = pr.w || 0;
    const sum = p0 + p1 + p2 + p3 + p4 + p6 + pw || 1;
    let ev = (
      p0 * wpNextVal(m, inn, 0, 0, wt, it) +
      p1 * wpNextVal(m, inn, 1, 0, wt, it) +
      p2 * wpNextVal(m, inn, 2, 0, wt, it) +
      p3 * wpNextVal(m, inn, 3, 0, wt, it) +
      p4 * wpNextVal(m, inn, 4, 0, wt, it) +
      p6 * wpNextVal(m, inn, 6, 0, wt, it) +
      pw * wpNextVal(m, inn, 0, 1, wt, it)
    ) / sum;
    if (isTail && it === "neu") ev += 0.08; // gentle logit nudge for tail-ender to rotate strike
    scored.push({ it, ev });
  }
  scored.sort((a, b) => b.ev - a.ev);
  if (o.greedy || m.lvl === "legend") return scored[0].it;
  // Difficulty levels: Easy & Normal sometimes pick a less-than-best option; Legend picks best; human Auto-AI plays Normal
  const humAuto = !!(m.aiT && m.aiT[inn.bat] === false);
  const effLvl = humAuto ? "normal" : (m.lvl || "normal");
  const u = rnd();
  if (effLvl === "hard") return (u < 0.92 || scored.length < 2) ? scored[0].it : scored[1].it;
  if (effLvl === "easy") {
    if (u < 0.55 || scored.length < 2) return scored[0].it;
    if (u < 0.83 || scored.length < 3) return scored[1].it;
    if (u < 0.96 || scored.length < 4) return scored[2].it;
    return scored[3].it;
  }
  // normal
  if (u < 0.78 || scored.length < 2) return scored[0].it;
  if (u < 0.96 || scored.length < 3) return scored[1].it;
  return scored[2].it;
}
function wpShadowLog(m, inn, curPick) {
  const wpPick = wpBatPick(m, inn, { wt: WP_W, greedy: true });
  if (!wpPick || wpPick === curPick) return;
  const tb = TB(m, inn), left = Math.max(1, tb - inn.B), ch = chase(m) && m.tgt > 0;
  const rrr = ch ? +((m.tgt - inn.R) / left * 6).toFixed(1) : 0;
  const ph = inn.B < tb * .3 ? "PP" : inn.B >= tb * .8 ? "DEATH" : "MID";
  const bFaced = (inn.bt && inn.bt[inn.st] && inn.bt[inn.st].b) || 0;
  const wp = +wpBatRun(wpBatFeat(m, inn), WP_W).toFixed(3);
  WP_SHADOW.push({
    inn: ch ? 2 : 1, ov: `${Math.floor(inn.B / 6)}.${inn.B % 6 + 1}`, ph, pitch: m.pitch || "bal", dew: !!m.dew,
    score: `${inn.R}/${inn.W}`, rrr, bat: nm(inn.st), bFaced, bowl: nm(inn.bow), spin: isSpin(inn.bow),
    cur: curPick, wpPick, wp
  });
  if (WP_SHADOW.length > 2000) WP_SHADOW.splice(0, WP_SHADOW.length - 2000);
}
let WPD_NEW = [];
const WPS_W = new WeakMap();
function wpRec(m, inn) {
  if (!inn || inn.so || m.nets || m.fc || m.cur > 1 || inn.st == null) return;
  let S = WPS_W.get(m); if (!S) { S = { last: "", s: [] }; WPS_W.set(m, S); }
  const key = m.cur + ":" + inn.B; if (S.last === key) return; S.last = key;
  try { S.s.push([inn.bat, wpBatFeat(m, inn).map(v => +v.toFixed(3))]); } catch (e) {}
}
function wpFlush(m, winner) {
  const S = WPS_W.get(m); if (!S) return;
  for (const [batTeam, x] of S.s) {
    const y = !winner || winner === "tie" ? 0.5 : (winner === batTeam ? 1 : 0);
    WPD_NEW.push({ x, y });
  }
  WPS_W.delete(m);
  if (WPD_NEW.length > 50000) WPD_NEW.splice(0, WPD_NEW.length - 50000);
}
const wpTake = () => { const o = WPD_NEW; WPD_NEW = []; return o; };
const wpShadowTake = () => { const o = WP_SHADOW; WP_SHADOW = []; return o; };
/* ============ v409 SELF-ADAPTING CONTEXTUAL BANDIT (BATTING + BOWLING) ============
   Learns directly from real post-tactics, post-anti-spam ball & match outcomes with
   hierarchical fallback (fine -> mid -> coarse) and exponential forgetting (MAX_N = 240).
   Default switch BANDIT_ON is OFF (set BANDIT_ON=1 or M._banditSwitch(true) to enable). */
let BANDIT_ON = process.env.BANDIT_ON === "1";
let BANDIT_Q = { bat: {}, bowl: {}, games: 0 };
const BANDIT_REC = new WeakMap();
const BANDIT_MAX_N = 240;

function banditBatKeys(m, inn) {
  const tb = Math.max(6, TB(m, inn)), left = Math.max(1, tb - inn.B);
  const ch = chase(m) && m.tgt > 0 ? 1 : 0;
  const ph = inn.B < tb * 0.30 ? 0 : inn.B >= tb * 0.80 ? 2 : 1;
  let rrrB = 1;
  if (ch) {
    const rrr = (m.tgt - inn.R) / left * 6;
    rrrB = rrr <= 7.5 ? 0 : rrr <= 10.0 ? 1 : rrr <= 12.5 ? 2 : rrr <= 15.0 ? 3 : 4;
  } else {
    const parOv = m.pitch === "flat" ? 10.2 : m.pitch === "green" ? 8.0 : (m.pitch === "dry" || m.pitch === "slow") ? 8.4 : 9.0;
    const crr = inn.B >= 6 ? (inn.R / inn.B * 6) : parOv;
    rrrB = crr < parOv - 1.2 ? 0 : crr > parOv + 1.2 ? 2 : 1;
  }
  const wl = Math.max(0, inn.xi.length - 1 - inn.W);
  const wlB = wl <= 3 ? 0 : wl <= 6 ? 1 : 2;
  const pt = m.pitch || "bal", dewNow = (m.dew && m.cur % 2 === 1) ? 1 : 0;
  const ptB = (pt === "flat" || pt === "red" || dewNow) ? 0 : (pt === "dry" || pt === "slow" || pt === "green") ? 2 : 1;
  const spB = (inn.bow != null && isSpin(inn.bow)) ? 1 : 0;
  const bFaced = (inn.st != null && inn.bt && inn.bt[inn.st] && inn.bt[inn.st].b) || 0;
  const setB = bFaced < 2 ? 0 : bFaced < 7 ? 1 : 2;
  let slogB = 0;
  if (inn.st != null && inn.ih) {
    const pfx = inn.st + ":", recent = inn.ih.filter(x => x.startsWith(pfx)).slice(-3);
    if (recent.some(x => x.endsWith(":hard"))) slogB = 1;
  }
  const coarse = `c:${ch}|${ph}|${rrrB}|${wlB}`;
  const mid    = `m:${ch}|${ph}|${rrrB}|${wlB}|${ptB}|${spB}`;
  const fine   = `f:${ch}|${ph}|${rrrB}|${wlB}|${ptB}|${spB}|${setB}|${slogB}`;
  return [fine, mid, coarse];
}

function banditBowlKeys(m, inn) {
  const tb = Math.max(6, TB(m, inn));
  const ph = inn.B < tb * 0.30 ? 0 : inn.B >= tb * 0.80 ? 2 : 1;
  const spB = (inn.bow != null && isSpin(inn.bow)) ? 1 : 0;
  const pt = m.pitch || "bal", dewNow = (m.dew && m.cur % 2 === 1) ? 1 : 0;
  const ptB = (pt === "flat" || pt === "red" || dewNow) ? 0 : (pt === "dry" || pt === "slow" || pt === "green") ? 2 : 1;
  const bFaced = (inn.st != null && inn.bt && inn.bt[inn.st] && inn.bt[inn.st].b) || 0;
  const setB = bFaced < 3 ? 0 : 1;
  let batAgg = 0;
  if (inn.st != null && inn.ih) {
    const pfx = inn.st + ":", recent = inn.ih.filter(x => x.startsWith(pfx)).slice(-3);
    if (recent.filter(x => x.endsWith(":hard") || x.endsWith(":agg")).length >= 2) batAgg = 1;
  }
  return [`f:${spB}|${ph}|${ptB}|${setB}|${batAgg}`, `c:${spB}|${ph}|${ptB}`];
}

function banditEval(table, keys, act, exploreC) {
  // Hierarchical Bayesian shrinkage: coarse -> mid -> fine
  let mean = 0.50, totN = 0;
  for (let i = keys.length - 1; i >= 0; i--) {
    const e = table[keys[i] + "|" + act];
    if (e && e[0] > 0) {
      const n = e[0], mVal = e[1] / n, priorK = i === 0 ? 10 : 6;
      mean = (n * mVal + priorK * mean) / (n + priorK);
      if (i === 0) totN = n;
    }
  }
  if (exploreC > 0) {
    let sumN = 1;
    for (const a of (act === "stock" || act === "flight" || act === "arm" || act === "googly" ? ["stock","flight","arm","googly"] : act === "def" || act === "neu" || act === "agg" || act === "hard" ? INTENTS : ["good","york","slow","bounce","wide"])) {
      const e = table[keys[0] + "|" + a]; if (e) sumN += e[0];
    }
    mean += exploreC * Math.sqrt(Math.log(sumN + 1) / (totN + 1));
  }
  return mean;
}

function banditBatPick(m, inn, opts) {
  if (inn.st == null || inn.bow == null) return null;
  if (inn.fh) return "hard";
  const o = opts || {}, tbl = (o.q && o.q.bat) || BANDIT_Q.bat;
  const left = Math.max(1, TB(m, inn) - inn.B);
  const sk = batSkill(inn.st), nsSk = inn.ns != null ? batSkill(inn.ns) : 0;
  const bFaced = (inn.bt && inn.bt[inn.st] && inn.bt[inn.st].b) || 0;
  const isTail = sk < 52 && (nsSk >= 70 || nsSk - sk >= 22) && left > 6;
  const noSlogBall1 = bFaced === 0 && left > 12;
  const allowed = INTENTS.filter(it => !((isTail || noSlogBall1) && it === "hard"));
  if (m.banditExplore && rnd() < m.banditExplore) return allowed[Math.floor(rnd() * allowed.length)];
  const keys = banditBatKeys(m, inn), ucb = m.banditExplore ? 0.14 : 0;
  const scored = allowed.map(it => ({ it, sc: banditEval(tbl, keys, it, ucb) + (isTail && it === "neu" ? 0.04 : 0) }));
  scored.sort((a, b) => b.sc - a.sc);
  if (o.greedy || m.lvl === "legend" || m.banditExplore) return scored[0].it;
  const humAuto = !!(m.aiT && m.aiT[inn.bat] === false);
  const effLvl = humAuto ? "normal" : (m.lvl || "normal");
  const u = rnd();
  if (effLvl === "hard") return (u < 0.92 || scored.length < 2) ? scored[0].it : scored[1].it;
  if (effLvl === "easy") {
    if (u < 0.55 || scored.length < 2) return scored[0].it;
    if (u < 0.83 || scored.length < 3) return scored[1].it;
    if (u < 0.96 || scored.length < 4) return scored[2].it;
    return scored[3].it;
  }
  if (u < 0.78 || scored.length < 2) return scored[0].it;
  if (u < 0.96 || scored.length < 3) return scored[1].it;
  return scored[2].it;
}

function banditBowlPick(m, inn, legalDels, opts) {
  if (!legalDels || !legalDels.length) return null;
  if (legalDels.length === 1) return legalDels[0];
  const o = opts || {}, tbl = (o.q && o.q.bowl) || BANDIT_Q.bowl;
  if (m.banditExplore && rnd() < m.banditExplore) return legalDels[Math.floor(rnd() * legalDels.length)];
  const keys = banditBowlKeys(m, inn), ucb = m.banditExplore ? 0.14 : 0;
  const cBowl = (_CoachesMod && _CoachesMod.coachDirective) ? _CoachesMod.coachDirective(inn.bowl).bowl : null;
  const scored = legalDels.map(d => ({ d, sc: banditEval(tbl, keys, d, ucb) + ((cBowl && cBowl[d]) || 0) }));
  scored.sort((a, b) => b.sc - a.sc);
  if (o.greedy || m.lvl === "legend" || m.banditExplore) return scored[0].d;
  const u = rnd();
  if (m.lvl === "hard") return (u < 0.90 || scored.length < 2) ? scored[0].d : scored[1].d;
  if (m.lvl === "easy") return scored[Math.min(scored.length - 1, u < 0.5 ? 0 : u < 0.8 ? 1 : 2)].d;
  return (u < 0.78 || scored.length < 2) ? scored[0].d : scored[1].d;
}

function banditRecBall(m, inn, intent, del, res) {
  if (!inn || inn.so || m.nets || m.fc || m.cur > 1 || !res || res.x) return;
  let S = BANDIT_REC.get(m);
  if (!S) { S = []; BANDIT_REC.set(m, S); }
  try {
    S.push({
      batTeam: inn.bat, bowlTeam: inn.bowl,
      batKeys: banditBatKeys(m, inn), intent,
      bowlKeys: banditBowlKeys(m, inn), del,
      r: res.r || 0, w: res.w ? 1 : 0,
      wl: Math.max(0, inn.xi.length - 1 - inn.W)
    });
  } catch (e) {}
}

function banditUpd(table, keys, act, reward) {
  for (const k of keys) {
    const kk = k + "|" + act;
    let e = table[kk];
    if (!e) e = table[kk] = [0, 0];
    // Exponential forgetting cap: keeps adapting automatically when rules or opponent habits change
    if (e[0] >= BANDIT_MAX_N) {
      const f = (BANDIT_MAX_N - 1) / e[0];
      e[0] *= f; e[1] *= f;
    }
    e[0] = +(e[0] + 1).toFixed(3);
    e[1] = +(e[1] + reward).toFixed(4);
  }
}

function banditFlush(m, winner) {
  const S = BANDIT_REC.get(m); if (!S || !S.length) return;
  BANDIT_REC.delete(m);
  if (m.banditFreeze) return;
  const targetQ = m.banditTrainQ || BANDIT_Q;
  for (const x of S) {
    const batWin = !winner || winner === "tie" ? 0.5 : (winner === x.batTeam ? 1.0 : 0.0);
    const bowlWin = 1.0 - batWin;
    // Blend actual match win with immediate ball efficiency (variance reduction, zero hardcoded strategy)
    const wCost = x.wl <= 3 ? 11 : x.wl <= 6 ? 8.5 : 6.5;
    const batImm = clamp(0.5 + ((x.r - x.w * wCost) / 14), 0, 1);
    const bowlImm = clamp(0.5 + ((x.w * 7.5 - (x.r - 1.35)) / 12), 0, 1);
    banditUpd(targetQ.bat, x.batKeys, x.intent, 0.65 * batWin + 0.35 * batImm);
    banditUpd(targetQ.bowl, x.bowlKeys, x.del, 0.60 * bowlWin + 0.40 * bowlImm);
  }
  targetQ.games = (targetQ.games || 0) + 1;
}


/* ============ v410 SPECIALIST AIs: CFR BATTING AI + BANDIT BOWLING AI + COACH DIRECTIVE ============
   - BOWL_AI_ON (default OFF): Bandit Bowling AI (BANDIT_Q.bowl, 394 dense buckets + Coach directive).
   - BAT_AI_ON  (default OFF): CFR Regret-Matching Batting AI (compact ~320 buckets, natural mixed strategy, auto-adapts). */
let BOWL_AI_ON = process.env.BOWL_AI_ON === "1";
let BAT_AI_ON  = process.env.BAT_AI_ON  === "1";
let CFR_Q = { reg: {}, val: {}, games: 0 };
const CFR_REC = new WeakMap();
const CFR_MAX_N = 300;
let _CoachesMod = null;
try { _CoachesMod = require("./coaches.js"); } catch (e) {}

function cfrBatKeys(m, inn) {
  const tb = Math.max(6, TB(m, inn)), left = Math.max(1, tb - inn.B);
  const ch = chase(m) && m.tgt > 0 ? 1 : 0;
  const ph = inn.B < tb * 0.30 ? 0 : inn.B >= tb * 0.80 ? 2 : 1;
  let rrrB = 1;
  if (ch) {
    const rrr = (m.tgt - inn.R) / left * 6;
    rrrB = rrr <= 8.5 ? 0 : rrr <= 11.5 ? 1 : rrr <= 14.5 ? 2 : 3;
  } else {
    const parOv = m.pitch === "flat" ? 10.2 : m.pitch === "green" ? 8.0 : (m.pitch === "dry" || m.pitch === "slow") ? 8.4 : 9.0;
    const crr = inn.B >= 6 ? (inn.R / inn.B * 6) : parOv;
    rrrB = crr < parOv - 1.5 ? 0 : crr > parOv + 1.5 ? 2 : 1;
  }
  const wl = Math.max(0, inn.xi.length - 1 - inn.W);
  const wlB = wl <= 3 ? 0 : wl <= 6 ? 1 : 2;
  let slogB = 0;
  if (inn.st != null && inn.ih) {
    const pfx = inn.st + ":", recent = inn.ih.filter(x => x.startsWith(pfx)).slice(-3);
    if (recent.filter(x => x.endsWith(":hard")).length >= 1) slogB = 1;
  }
  const coarse = `c:${ch}|${ph}|${rrrB}|${wlB}`;
  const fine   = `f:${ch}|${ph}|${rrrB}|${wlB}|${slogB}`;
  return [fine, coarse];
}

function cfrProbs(q, keys, allowed, coachBat) {
  // Regret Matching over hierarchical fine -> coarse buckets
  const pos = []; let sum = 0;
  for (const it of allowed) {
    let r = 0, wSum = 0;
    for (let i = 0; i < keys.length; i++) {
      const e = q.reg[keys[i] + "|" + it];
      if (e && e[0] > 0) {
        const w = i === 0 ? Math.min(1, e[0] / 12) : 0.45;
        r += (e[1] / e[0]) * w;
        wSum += w;
      }
    }
    const meanReg = wSum > 0 ? (r / wSum) : (it === "agg" ? 0.04 : it === "hard" ? 0.03 : it === "neu" ? 0.02 : 0.005);
    const nudge = (coachBat && coachBat[it]) || 0;
    const v = Math.max(0.005, meanReg + 0.025 + nudge);
    pos.push({ it, v }); sum += v;
  }
  if (sum <= 0) return allowed.map(it => ({ it, p: 1 / allowed.length }));
  return pos.map(x => ({ it: x.it, p: x.v / sum }));
}

function cfrBatPick(m, inn, opts) {
  if (inn.st == null || inn.bow == null) return null;
  if (inn.fh) return "hard";
  const o = opts || {}, q = o.q || CFR_Q;
  const left = Math.max(1, TB(m, inn) - inn.B);
  const sk = batSkill(inn.st), nsSk = inn.ns != null ? batSkill(inn.ns) : 0;
  const bFaced = (inn.bt && inn.bt[inn.st] && inn.bt[inn.st].b) || 0;
  const isTail = sk < 52 && (nsSk >= 70 || nsSk - sk >= 22) && left > 6;
  const noSlogBall1 = bFaced === 0 && left > 12;
  const allowed = INTENTS.filter(it => !((isTail || noSlogBall1) && it === "hard"));
  if (m.cfrExplore && rnd() < m.cfrExplore) return allowed[Math.floor(rnd() * allowed.length)];
  const keys = cfrBatKeys(m, inn);
  const coachBat = (_CoachesMod && _CoachesMod.coachDirective) ? _CoachesMod.coachDirective(inn.bat).bat : null;
  let probs = cfrProbs(q, keys, allowed, coachBat);
  if (isTail) probs = probs.map(x => ({ it: x.it, p: x.it === "neu" ? x.p * 1.8 : x.p }));
  // Sharpen distribution by difficulty (Legend = sharp CFR mix; Easy/Normal = flatter/noisier)
  const humAuto = !!(m.aiT && m.aiT[inn.bat] === false);
  const effLvl = o.sharp ? "legend" : humAuto ? "normal" : (m.lvl || "normal");
  const temp = effLvl === "legend" ? 2.2 : effLvl === "hard" ? 1.6 : effLvl === "easy" ? 0.65 : 1.15;
  let sP = 0;
  const wt = probs.map(x => { const v = Math.pow(Math.max(1e-4, x.p), temp); sP += v; return { it: x.it, v }; });
  let u = rnd() * sP;
  for (const x of wt) { u -= x.v; if (u <= 0) return x.it; }
  return wt[wt.length - 1].it;
}

function cfrRecBall(m, inn, intent, res) {
  if (!inn || inn.so || m.nets || m.fc || m.cur > 1 || !res || res.x) return;
  let S = CFR_REC.get(m); if (!S) { S = []; CFR_REC.set(m, S); }
  try {
    S.push({ batTeam: inn.bat, keys: cfrBatKeys(m, inn), intent, r: res.r || 0, w: res.w ? 1 : 0, wl: Math.max(0, inn.xi.length - 1 - inn.W) });
  } catch (e) {}
}

function cfrFlush(m, winner) {
  const S = CFR_REC.get(m); if (!S || !S.length) return;
  CFR_REC.delete(m);
  if (m.cfrFreeze) return;
  const q = m.cfrTrainQ || CFR_Q;
  for (const x of S) {
    const win = !winner || winner === "tie" ? 0.5 : (winner === x.batTeam ? 1.0 : 0.0);
    // 10-over balanced immediate reward: rewards boundaries/strike rate while respecting late-order wickets
    const wCost = x.wl <= 2 ? 9.0 : x.wl <= 5 ? 6.0 : 4.2;
    const imm = clamp(0.5 + (x.r - x.w * wCost) / 12, 0, 1);
    const rew = 0.60 * win + 0.40 * imm;
    for (const k of x.keys) {
      let ve = q.val[k]; if (!ve) ve = q.val[k] = [0, 0];
      const baseV = ve[0] > 0 ? ve[1] / ve[0] : 0.50;
      const reg = rew - baseV; // counterfactual advantage vs bucket average
      if (ve[0] >= CFR_MAX_N) { const f = (CFR_MAX_N - 1) / ve[0]; ve[0] *= f; ve[1] *= f; }
      ve[0] = +(ve[0] + 1).toFixed(2); ve[1] = +(ve[1] + rew).toFixed(4);
      const rk = k + "|" + x.intent;
      let re = q.reg[rk]; if (!re) re = q.reg[rk] = [0, 0];
      if (re[0] >= CFR_MAX_N) { const f = (CFR_MAX_N - 1) / re[0]; re[0] *= f; re[1] *= f; }
      re[0] = +(re[0] + 1).toFixed(2); re[1] = +(re[1] + reg).toFixed(4);
    }
  }
  q.games = (q.games || 0) + 1;
}


/* ============ v411 RESIDUAL SPECIALIST AIs (ON TOP OF v406 + COACH AI DIRECTIVE) ============
   Starts at 100% v406 strength and applies bounded learned multipliers (0.72x..1.38x) from
   CFR Batting + Bandit Bowling + Coach Directive so it adapts without losing v406 player traits.
   Default switch RESIDUAL_AI_ON is OFF (set RESIDUAL_AI_ON=1 or M._residualSwitch(true) to enable). */
let RESIDUAL_AI_ON = process.env.RESIDUAL_AI_ON === "1";
/* ============ v452 HYBRID ALPHAZERO-CRICKET (OPTION 3) ============
   Zero hardcoded tactical rules: Neural Value + Policy Network + Side-Effect-Free
   Expectimax / 2-Ball Lookahead Search + Live Per-Match Bayesian Opponent Model.
   Default: controlled by ALPHACR_ON env or per-team override m.alphaCr[teamKey]. */
let ALPHACR_ON = process.env.ALPHACR_ON !== "0";
let ALPHACR_W = null;
try { const _aw = require("./alphacr_w.json"); if (_aw && _aw.V) ALPHACR_W = _aw; } catch (e) {}
const _acApi = {
  TB: (m, inn) => TB(m, inn),
  chase: m => chase(m),
  quota: m => quota(m),
  isSpin: i => isSpin(i),
  isFrontlineBowler: i => isFrontlineBowler(i),
  arsenal: i => arsenal(i),
  batSkill: i => batSkill(i),
  bowlSkill: i => bowlSkill(i),
  effBatRating: (m, inn, i) => effBatRating(m, inn, i),
  effBowlRating: (m, inn, i) => effBowlRating(m, inn, i),
  getSubStats: i => getSubStats(i),
  bowlPhase: i => bowlPhase(i),
  fieldsAllowed: (m, inn) => fieldsAllowed(m, inn),
  eligible: (m, inn) => eligible(m, inn),
  cover36: (inn,zone)=>!!inn.spots&&!!REG[zone]&&spotsToF(inn.spots,inn.fld)
    .some(([angle,r])=>r>.6&&inReg(angle,...REG[zone])),
  isLHB: i => !!(P[i] && _REAL_LHB.has(P[i][0])),
  playerName: i => (P[i] ? P[i][0] : ""),
  playerRole: i => (P[i] ? P[i][1] : ""),
  isOpener: i => !!(P[i] && OPEN && OPEN.has(P[i][0])),
  style: i => (typeof STY === "function" ? STY(i) : null),
  attr: i => (typeof ATT === "function" ? ATT(i) : null),
  batShots: i => (typeof batShots === "function" ? batShots(i) : null),
  traits: i => traits(i),
  special: i => special(i),
  coachDirective: teamKey => {
    try { return (_CoachesMod && _CoachesMod.coachDirective && teamKey) ? _CoachesMod.coachDirective(teamKey) : null; }
    catch (e) { return null; }
  },
  fieldOpenness: (inn, fldOv) => {
    try {
      const F = spotsToF(inn && inn.spots, fldOv || (inn && inn.fld) || "bal");
      const o = fieldRead(F, { cover: 1, point: 1, third: 1 }).open;
      const l = fieldRead(F, { leg: 1, fine: 1 }).open;
      const st = fieldRead(F, { straight: 1 }).open;
      return [clamp((o - 0.45) * 2.2, -1, 1), clamp((l - 0.45) * 2.2, -1, 1), clamp((st - 0.45) * 2.2, -1, 1)];
    } catch (e) { return [0, 0, 0]; }
  },
  ballProbs: (m, inn, bat, bowl, intent, del, eff, ln) => ballProbs(m, inn, bat, bowl, intent, del, eff, ln)
};
function _alphaCrWeightFor(m, teamKey) {
  if (!AlphaCr || !m || m.fc || m.nets) return null;
  if (m.alphaCr && m.alphaCr[teamKey]) return m.alphaCr[teamKey] === true ? ALPHACR_W : m.alphaCr[teamKey];
  if (m.alphaCr && m.alphaCr[teamKey] === false) return null;
  if (ALPHACR_ON && ALPHACR_W) return ALPHACR_W;
  return null;
}
function alphaCrStats() {
  return { batFrom: 900, on: ALPHACR_ON, loaded: !!ALPHACR_W, gen: ALPHACR_W ? (ALPHACR_W.gen || 0) : 0, games: ALPHACR_W ? (ALPHACR_W.games || 0) : 0 };
}
if (typeof process !== "undefined" && process.env) console.log("residual coach AI: " + (RESIDUAL_AI_ON ? "ON" : "OFF"));

function residualBatApply(m, inn, w) {
  const q = (m.resAiBat && m.resAiBat[inn.bat]) || (RESIDUAL_AI_ON && (CFR_Q.games || 0) >= 20 ? CFR_Q : null);
  if (!q || !q.reg || inn.st == null || inn.bow == null) return;
  const keys = cfrBatKeys(m, inn);
  const coachBat = (_CoachesMod && _CoachesMod.coachDirective) ? _CoachesMod.coachDirective(inn.bat).bat : null;
  for (const it of INTENTS) {
    if (!w[it] || w[it] <= 0) continue;
    let r = 0, wSum = 0;
    for (let i = 0; i < keys.length; i++) {
      const e = q.reg[keys[i] + "|" + it];
      if (e && e[0] > 0) {
        const wt = i === 0 ? Math.min(1, e[0] / 12) : 0.45;
        r += (e[1] / e[0]) * wt; wSum += wt;
      }
    }
    const meanReg = wSum > 0 ? (r / wSum) : 0;
    const nudge = (coachBat && coachBat[it]) || 0;
    w[it] *= clamp(1 + meanReg * 2.4 + nudge * 2.0, 0.72, 1.38);
  }
}

function residualBowlApply(m, inn, w) {
  const q = (m.resAiBowl && m.resAiBowl[inn.bowl]) || (RESIDUAL_AI_ON && (BANDIT_Q.games || 0) >= 20 ? BANDIT_Q : null);
  if (!q || !q.bowl || inn.bow == null) return;
  const keys = banditBowlKeys(m, inn);
  const cBowl = (_CoachesMod && _CoachesMod.coachDirective) ? _CoachesMod.coachDirective(inn.bowl).bowl : null;
  for (const d of Object.keys(w)) {
    if (!w[d] || w[d] <= 0) continue;
    const sc = banditEval(q.bowl, keys, d, 0);
    const nudge = (cBowl && cBowl[d]) || 0;
    w[d] *= clamp(1 + (sc - 0.50) * 2.8 + nudge * 2.0, 0.72, 1.38);
  }
}

function cfrStats() {
  return { batOn: BAT_AI_ON, bowlOn: BOWL_AI_ON, games: CFR_Q.games || 0, batBuckets: Object.keys(CFR_Q.val || {}).length, bowlBuckets: Object.keys(BANDIT_Q.bowl || {}).length };
}

function banditStats() {
  return { on: BANDIT_ON, games: BANDIT_Q.games || 0, batKeys: Object.keys(BANDIT_Q.bat || {}).length, bowlKeys: Object.keys(BANDIT_Q.bowl || {}).length };
}


function mindTake() { const o = {}; if (Object.keys(PAIR_NEW).length) o._pr = PAIR_NEW; PAIR_NEW = {}; if (Object.keys(DUEL_NEW).length) o._du = DUEL_NEW; if (Object.keys(WKM_NEW).length) o._wz = WKM_NEW; if (Object.keys(PAT_NEW).length) o._pt = PAT_NEW; DUEL_NEW = {}; WKM_NEW = {}; PAT_NEW = {}; return o; }
function mindSet(t) { if (!t) return; if (t._pr) PAIR = t._pr; if (t._du) DUEL = t._du; if (t._wz) WKM = t._wz; if (t._pt) PAT = t._pt; }
/* the scouting card before a match: form, mood, learnt weak spots, big duels and where they score */
function mindScout(m, tf) {
  const out = { p: {}, d: [] }, xa = (m.xi && m.xi[m.a]) || [], xb = (m.xi && m.xi[m.b]) || [];
  for (const i of xa.concat(xb)) { if (!P[i]) continue; const e = {}; const f = tf && tf[i]; if (f != null && Math.abs(f) >= .3) e.f = +(+f).toFixed(2);
    if (P[i][1] !== "BOWL") { const wp = mindWeak(i, false), ws = mindWeak(i, true); const wk = wp && (!ws || wp.c >= ws.c) ? wp : ws; if (wk && wk.c >= .2) e.wk = (wk.z[0] === "S" ? "spin: " : "pace: ") + wk.lab;
      let best = null, tot = 0; for (const g in REG) { const v = (PAT[i + "_" + g] || [0])[0]; tot += v; if (!best || v > best[1]) best = [g, v]; } if (tot >= 60 && best && best[1] / tot >= .3) e.sc = best[0]; }
    if (Object.keys(e).length) out.p[i] = e; }
  const pairs = (bats, bowls) => { for (const b of bats) for (const o of bowls) { const d = duelOf(b, o); if (d && d[0] >= 6 && d[2] >= 2) out.d.push([o, b, d[2], d[1], d[0]]); else if (d && d[0] >= 12 && d[2] === 0 && d[1] / d[0] >= 1.8) out.d.push([o, b, 0, d[1], d[0]]); } };
  pairs(xa, xb.filter(i => P[i][1] !== "BAT" && P[i][1] !== "WK")); pairs(xb, xa.filter(i => P[i][1] !== "BAT" && P[i][1] !== "WK"));
  out.d.sort((x, y) => y[2] - x[2] || y[3] / y[4] - x[3] / x[4]); out.d = out.d.slice(0, 4);
  if (Object.keys(out.p).length < 4) {
    const top = xa.concat(xb).filter(i => P[i] && !out.p[i]).sort((a, b) => P[b][3] - P[a][3]).slice(0, 6);
    for (const i of top) {
      const r = P[i][1], st = STY(i) || {};
      const note = r === "BOWL" ? (isSpin(i) ? "Spin threat" : "Pace attack") : (st.sig === "slog" ? "Power hitter" : st.sig === "class" ? "Anchor" : "Key batter");
      out.p[i] = { sc: note + " · ★" + P[i][3] };
    }
  }
  return out;
}
/* after the match: what they learnt (plain lines) */
function mindLearnt(m) {
  const L = [], l = m.lrn || {};
  for (const k in l) { if (l[k] < 1) continue;
    if (k[0] === "d" && l[k] >= 2) { const [o, b] = k.slice(1).split("_").map(Number); if (P[o] && P[b]) L.push(`🧠 ${nm(o)} has ${nm(b)}'s number: out to him ${l[k]} times today`); }
    if (k[0] === "z") { const mt = k.slice(1).match(/^(\d+)([SP][yfgs][oml])$/); if (mt && l[k] >= 1) { const b = +mt[1], z = mt[2], e = WKM[b + "_" + z]; if (P[b] && e && e[2] >= 2 && e[2] / e[0] > .08) L.push(`🧠 Bowlers have learnt ${nm(b)} struggles against the ${mzLabel(z)}${z[0] === "S" ? " from spin" : ""}`); } } }
  return [...new Set(L)].slice(0, 5);
}
const lenZone = y => y < .03 ? "ft" : y < .15 ? "york" : y < .35 ? "full" : y < .6 ? "good" : y < .8 ? "short" : "bouncer";
/* ===== Real-Cricket Ball -> Shot Map & Batter Archetypes =====
   levels: 2 = natural shot, 1 = playable, 0 = risky, -1 = disallowed / wrong shot for this ball or batter */
const SHAPE = { midwicket:"flick", off_drive: "drive", on_drive: "sdrive", inside_out: "drive", leg_glance: "flick", loft: "drive", late_cut: "cut", upper_cut: "cut", hook: "pull", slog_sweep: "sweep", switch: "rsweep", ramp: "scoop", punch: "punch", charge: "drive" };
const SHOT_SIDE = { midwicket:"leg", off_drive: "off", on_drive: "any", inside_out: "off", leg_glance: "leg", drive: "off", cut: "off", late_cut: "off", upper_cut: "off", rsweep: "off", switch: "off", sdrive: "any", loft: "any", charge: "any", punch: "any", def: "any", flick: "leg", pull: "leg", hook: "leg", sweep: "leg", slog_sweep: "leg", heli: "leg", scoop: "leg", ramp: "leg" };
const _SCOOP_360 = new Set(["Suryakumar Yadav", "Jos Buttler", "AB de Villiers", "Tillakaratne Dilshan"]);
const _HELI_FIN = new Set(["MS Dhoni", "Hardik Pandya", "Andre Russell", "Rinku Singh", "Kieron Pollard", "Tim David", "Rahul Tewatia", "Rashid Khan", "Abdul Samad", "Shashank Singh", "Ashutosh Sharma"]);
const _RSWEEP_BAT = new Set(["Rishabh Pant", "Glenn Maxwell", "Kevin Pietersen", "Liam Livingstone", "Suryakumar Yadav", "AB de Villiers", "Jos Buttler", "Harry Brook", "Dewald Brevis"]);
const _CLASSICAL_BAT = new Set(["Virat Kohli", "Kane Williamson", "KL Rahul", "Shubman Gill", "Ruturaj Gaikwad", "Sai Sudharsan", "Sachin Tendulkar", "Rahul Dravid", "Jacques Kallis", "Ricky Ponting", "Mahela Jayawardene", "Kumar Sangakkara", "Steve Smith", "Faf du Plessis", "Ajinkya Rahane", "Devon Conway", "Michael Hussey", "VVS Laxman", "Cheteshwar Pujara", "S Badrinath", "Manish Pandey", "Shreyas Iyer", "Karun Nair"]);
const _POWER_BAT = new Set(["Rohit Sharma", "Chris Gayle", "Nicholas Pooran", "Travis Head", "David Warner", "Brendon McCullum", "Virender Sehwag", "Adam Gilchrist", "Yashasvi Jaiswal", "Phil Salt", "Jake Fraser-McGurk", "Abhishek Sharma", "Matthew Hayden", "Shane Watson", "Marcus Stoinis", "Mitchell Marsh", "Cameron Green", "Rovman Powell", "Shimron Hetmyer", "Evin Lewis", "Finn Allen", "Yuvraj Singh", "Yusuf Pathan", "Andrew Symonds"]);
const _SPIN_HIT_BAT = new Set(["Heinrich Klaasen", "Liam Livingstone", "Suryakumar Yadav", "Rishabh Pant", "Shivam Dube", "Rajat Patidar", "Shreyas Iyer", "Sanju Samson", "Abhishek Sharma", "Nitish Rana", "Tilak Varma"]);

function shotProf(bat) {
  const name = P[bat] ? P[bat][0] : "", sig = (STY(bat) || {}).sig || "", bsh = batShots(bat), p = P[bat] || [];
  const tail = p[1] === "BOWL" && baseBatSkill(bat) < 60; // every specialist bowler bats like a tail-ender, however good his bowling
  const classical = _CLASSICAL_BAT.has(name) || sig === "class";
  const power = _POWER_BAT.has(name) || sig === "slog";
  const scoop = !tail && !classical && (_SCOOP_360.has(name) || sig === "scoop");
  const heli = !tail && !classical && (_HELI_FIN.has(name) || sig === "heli");
  const rsweep = !tail && !classical && (_RSWEEP_BAT.has(name) || sig === "rsweep");
  const spinHitter = !tail && (_SPIN_HIT_BAT.has(name) || sig === "spin");
  const ramp = !tail && !classical && !power && (scoop || !!bsh.ramp);
  const sweep = !tail; // every recognised batter can sweep (finishers included)
  return { scoop, heli, rsweep, slog: power, power, classical, spinHitter, ramp, sweep, tail };
}
function ballKind(del, zone, sp) { /* -> [length class, googly?] ; Y=yorker, F=full/flight, G=good, S=short, B=bouncer, W=wide */
  if (del === "wide") return ["W", false];
  let L = zone ? ({ ft: "F", york: "Y", full: "F", flight: "F", good: "G", short: "S", bouncer: sp ? "S" : "B" }[zone] || "G") : "G";
  if (!zone) L = del === "york" ? "Y" : (del === "bounce" || del === "bouncer") ? (sp ? "S" : "B") : (del === "flight" || del === "full") ? "F" : "G";
  if (del === "york" && !sp) L = "Y";
  else if (!sp && (del === "bounce" || del === "bouncer")) L = (zone === "short") ? "S" : "B";
  if (sp && L === "B") L = "S"; // Spinners cannot bowl head-high bouncers; shortest spin is back-of-a-length ("S")
  return [L, del === "googly" || del === "carrom"];
}
function shotLevel(shot, del, zone, ln, sp, prof, effAx, rawAx) {
  const sh = SHAPE[shot] || shot, [L, gg] = ballKind(del, zone, sp), i = ln === "off" ? 0 : ln === "leg" ? 2 : 1, g = (o, st, lg) => [o, st, lg];
  if (prof.tail && (shot === "scoop" || shot === "ramp" || shot === "heli" || shot === "rsweep" || shot === "sweep" || shot === "slog_sweep" || shot === "late_cut" || shot === "upper_cut" || shot === "charge")) return -1;
  if (prof.classical && (shot === "scoop" || shot === "ramp" || shot === "heli" || shot === "rsweep")) return -1;
  if (!prof.heli && shot === "heli") return -1;
  if (!prof.scoop && !prof.ramp && (shot === "scoop" || shot === "ramp")) return -1;
  if (!prof.rsweep && shot === "rsweep") return -1;
  if (!prof.sweep && (shot === "sweep" || shot === "slog_sweep")) return -1;
  // Disallow sweeping/flicking/pulling a ball pitched wide outside off (>0.36) or cutting a ball pitched on leg stump (<-0.15)
  const chkW = (rawAx != null && isFinite(rawAx) && effAx != null && isFinite(effAx)) ? Math.max(rawAx, effAx) : effAx;
  const chkL = (rawAx != null && isFinite(rawAx) && effAx != null && isFinite(effAx)) ? Math.min(rawAx, effAx) : effAx;
  if (chkW != null && isFinite(chkW) && (sh === "sweep" || sh === "flick" || sh === "pull") && chkW > 0.36) return -1;
  if (chkL != null && isFinite(chkL) && sh === "cut" && chkL < -0.15) return -1;
  if (!sp && del === "slow" && (sh === "pull" || sh === "cut") && L !== "B" && L !== "S" && shot !== "late_cut") return 0; // Slower ball: early cut/pull is mistimed (0), late_cut is fine
  const T = sp ? {
    def:    { Y: g(2, 2, 2), F: g(2, 2, 2), G: g(2, 2, 2), S: g(2, 2, 2), B: g(2, 2, 2), W: g(0, 0, 0) },
    drive:  { Y: g(1, 1, 1), F: g(2, 2, 1), G: g(2, 2, 1), S: g(1, 1, 0), B: g(1, 1, 0), W: g(1, 0, -1) },
    sdrive: { Y: g(2, 2, 1), F: g(2, 2, 2), G: g(2, 2, 2), S: g(1, 2, 1), B: g(1, 2, 1), W: g(0, 0, 0) },
    punch:  { Y: g(1, 1, 1), F: g(1, 2, 1), G: g(2, 2, 2), S: g(2, 2, 2), B: g(2, 2, 2), W: g(1, 0, 0) },
    flick:  { Y: g(0, 2, 2), F: g(0, 2, 2), G: g(0, 2, 2), S: g(0, 2, 2), B: g(0, 2, 2), W: g(-1, 0, 1) },
    cut:    { Y: g(-1, -1, -1), F: g(0, -1, -1), G: g(1, -1, -1), S: g(2, 2, -1), B: g(2, 2, -1), W: g(2, 1, -1) },
    pull:   { Y: g(-1, -1, -1), F: g(-1, 0, 0), G: g(0, 1, 1), S: g(1, 2, 2), B: g(1, 2, 2), W: g(-1, 0, 1) },
    sweep:  { Y: g(-1, -1, -1), F: g(0, 2, 2), G: g(0, 2, 2), S: g(-1, 0, 0), B: g(-1, -1, -1), W: g(-1, -1, 0) },
    scoop:  { Y: g(0, prof.scoop || prof.ramp ? 2 : 0, prof.scoop || prof.ramp ? 2 : 0), F: g(0, prof.scoop || prof.ramp ? 1 : 0, prof.scoop || prof.ramp ? 1 : 0), G: g(-1, 0, 0), S: g(-1, -1, -1), B: g(-1, -1, -1), W: g(-1, -1, -1) },
    heli:   { Y: g(0, prof.heli ? 2 : 1, prof.heli ? 2 : 1), F: g(0, prof.heli ? 2 : 1, prof.heli ? 2 : 1), G: g(0, prof.heli ? 1 : 0, prof.heli ? 1 : 0), S: g(-1, 0, 0), B: g(-1, 0, 0), W: g(-1, -1, -1) },
    rsweep: { Y: g(0, 0, 0), F: g(prof.rsweep ? 2 : 1, prof.rsweep ? 2 : 1, 1), G: g(prof.rsweep ? 2 : 1, prof.rsweep ? 2 : 1, 1), S: g(prof.rsweep ? 0 : -1, 0, -1), B: g(-1, -1, -1), W: g(0, -1, -1) }
  } : {
    def:    { Y: g(2, 2, 2), F: g(2, 2, 2), G: g(2, 2, 2), S: g(2, 2, 2), B: g(1, 1, 1), W: g(0, 0, 0) },
    drive:  { Y: g(1, 1, 0), F: g(2, 2, 1), G: g(2, 1, 0), S: g(0, 0, 0), B: g(-1, -1, -1), W: g(1, 0, -1) },
    sdrive: { Y: g(1, 2, 1), F: g(2, 2, 2), G: g(1, 2, 1), S: g(1, 1, 1), B: g(-1, -1, -1), W: g(0, 0, 0) },
    punch:  { Y: g(0, 1, 1), F: g(1, 2, 1), G: g(2, 2, 1), S: g(2, 2, 2), B: g(-1, -1, -1), W: g(1, 0, 0) },
    flick:  { Y: g(0, 1, 1), F: g(0, 2, 2), G: g(0, 2, 2), S: g(0, 1, 2), B: g(-1, -1, -1), W: g(-1, -1, 1) },
    cut:    { Y: g(-1, -1, -1), F: g(0, -1, -1), G: g(1, -1, -1), S: g(2, 1, 0), B: g(2, 1, 0), W: g(2, 1, -1) },
    pull:   { Y: g(-1, -1, -1), F: g(-1, 0, 0), G: g(-1, 0, 0), S: g(1, 2, 2), B: g(1, 2, 2), W: g(-1, 0, 1) },
    sweep:  { Y: g(-1, -1, -1), F: g(-1, -1, -1), G: g(-1, -1, -1), S: g(-1, -1, -1), B: g(-1, -1, -1), W: g(-1, -1, -1) },
    scoop:  { Y: g(-1, prof.scoop ? 2 : prof.ramp ? 1 : -1, prof.scoop ? 2 : prof.ramp ? 1 : -1), F: g(-1, prof.scoop ? 2 : prof.ramp ? 1 : -1, prof.scoop ? 2 : prof.ramp ? 1 : -1), G: g(-1, 0, 0), S: g(-1, -1, -1), B: g(-1, -1, -1), W: g(-1, -1, -1) },
    heli:   { Y: g(0, prof.heli ? 2 : -1, prof.heli ? 2 : -1), F: g(0, prof.heli ? 2 : -1, prof.heli ? 2 : -1), G: g(0, prof.heli ? 1 : -1, prof.heli ? 1 : -1), S: g(-1, -1, -1), B: g(-1, -1, -1), W: g(-1, -1, -1) },
    rsweep: { Y: g(-1, -1, -1), F: g(0, -1, -1), G: g(0, -1, -1), S: g(-1, -1, -1), B: g(-1, -1, -1), W: g(-1, -1, -1) }
  };
  const row = T[sh]; if (!row) return 1;
  let lv = row[L][i];
  if (!sp && shot === "charge") lv = (L === "F") ? Math.min(lv, 1) : (L === "G") ? Math.min(lv, 0) : -1; // v528: charging pace is high-risk, never a free drive!
  if (!sp && shot === "upper_cut" && L !== "S" && L !== "B") lv = (L === "Y" || L === "F") ? -1 : 0; // v528: cannot upper-cut a knee-high good/wide ball
  if (!sp && L === "B" && shot === "cut" && !prof.tail) lv = 0; // Bouncer: ground cut is harder than upper_cut
  if (sp && (ln === "off" || (effAx != null && effAx > 0.16)) && (shot === "slog_sweep" || shot === "sweep")) lv = (effAx != null && effAx > 0.28) ? -1 : 0;
  if (effAx != null && effAx > 0.18 && (sh === "flick" || (sh === "pull" && L !== "S" && L !== "B"))) lv = Math.min(lv, effAx > 0.27 && !sp ? -1 : 0); /* across the line to a ball outside off: lbw / leading edge */
  if (gg && (sh === "sweep" || sh === "flick" || shot === "charge" || shot === "loft" || sh === "scoop")) lv = Math.min(lv, sh === "scoop" ? -1 : 1);
  /* v572 real-life shot fit: shots that share a shape still have their own best balls */
  if (shot === "loft") { if (L === "Y") lv = Math.min(lv, 0); else if (L === "G") lv = sp ? Math.min(lv, 1) : (i === 0 ? Math.min(lv, 0) : Math.min(lv, 1)); else if (sp && L === "S") lv = Math.min(lv, 0); } /* lofting a yorker or a good length outside off is a top-edge or a skier */
  if (shot === "inside_out") { if (L === "Y") lv = Math.min(lv, 0); else if (L === "F") lv = [1, 2, 2][i]; else if (L === "G") lv = sp ? [1, 2, 2][i] : [0, 1, 1][i]; } /* made from the stumps/leg stump, hit over cover */
  if (shot === "midwicket" && L === "Y") lv = Math.min(lv, 0); /* a yorker cannot be slogged */
  if (shot === "punch" && L === "Y") lv = Math.min(lv, 0); /* back-foot punch to a yorker: too late */
  if (!sp && shot === "punch" && L === "F") lv = Math.min(lv, 1);
  if (!sp && (shot === "drive" || shot === "off_drive") && L === "G") lv = Math.min(lv, 1); /* driving a good length outside off: the edge to slip */
  if (!sp && sh === "sdrive" && L === "Y") lv = Math.min(lv, 1);
  if (!sp && shot === "hook" && L === "S") lv = Math.min(lv, 1); /* hook is for the bouncer, pull for the short ball */
  if (!sp && shot === "pull" && L === "B") lv = Math.min(lv, 1);
  if (!sp && shot === "late_cut" && L === "B") lv = Math.min(lv, 1); /* a bouncer outside off is upper-cut, not late-cut */
  if (sp && shot === "upper_cut") lv = Math.min(lv, 0); /* spin doesn't bounce enough to upper-cut */
  if (sp && L === "S" && (shot === "drive" || shot === "off_drive" || shot === "charge")) lv = Math.min(lv, 0); /* driving a short spinner / charging and finding it short */
  if (sp && L === "S" && (shot === "sdrive" || shot === "on_drive")) lv = Math.min(lv, 1);
  if (shot === "leg_glance" && L === "B" && i === 2) lv = Math.max(lv, 1); /* a short ball down leg can be glanced fine */
  if (prof.classical && (sh === "drive" || sh === "sdrive" || sh === "flick" || shot === "late_cut" || sh === "punch") && shot !== "charge" && lv >= 1) lv = 2; // Classical mastery
  if (prof.power && (sh === "pull" || shot === "hook" || shot === "loft" || (sp && shot === "charge")) && lv >= 1) lv = 2; // Power hitters dominate pulls/hooks & lofts (and spin charges)
  return lv;
}
const FITMUL = { 2: [1.14, 1.12, .84], 1: [1, 1, 1], 0: [.76, .68, 1.25], "-1": [.25, .15, 2.3] };
const FITSUIT = { 2: 1.06, 1: 1, 0: .85, "-1": .5 };

function bestShotFor(dir, del, zone, ln, sp, prof, loft, recent) {
  const [L] = ballKind(del, zone, sp);
  let C;
  if (!sp) {
    if (L === "Y") C = ln === "off" ? ["drive", "sdrive", "def"] : (loft && prof.heli ? ["heli", "scoop", "flick", "sdrive"] : ["flick", "sdrive", "scoop", "def"]);
    else if (L === "F") C = ln === "off" ? (loft ? ["loft", "drive", "sdrive"] : ["drive", "sdrive", "late_cut"]) : (loft && prof.heli ? ["heli", "loft", "flick", "sdrive"] : loft ? ["loft", "flick", "sdrive"] : ln === "leg" ? ["flick", "sdrive", "loft"] : ["sdrive", "flick", "loft", "drive"]);
    else if (L === "G") C = ln === "off" ? (loft ? ["loft", "drive", "cut", "punch"] : ["drive", "cut", "punch", "late_cut", "sdrive"]) : (loft ? ["loft", "pull", "flick", "sdrive"] : ln === "leg" ? ["flick", "pull", "sdrive", "punch"] : ["sdrive", "flick", "punch", "loft"]);
    else if (L === "S") C = ln === "off" ? (loft ? ["upper_cut", "cut", "punch", "late_cut"] : ["cut", "punch", "late_cut", "upper_cut"]) : ["pull", "hook", "flick", "punch"];
    else if (L === "B") C = ln === "off" ? ["upper_cut", "cut", "late_cut", "def"] : (loft ? ["hook", "pull", "def"] : ["pull", "hook", "def"]);
    else C = loft ? ["upper_cut", "cut", "late_cut"] : ["cut", "late_cut", "drive"];
  } else {
    if (L === "F") {
      if (ln === "off") C = loft ? ["loft", "charge", "drive", "rsweep", "sdrive"] : ["drive", "sdrive", "rsweep", "late_cut"];
      /* full on the pads / stumps: whip it off the toes, play straight, or step out and loft it. Sweeping a full ball on leg stump is how batters get lbw / bowled */
      else C = loft ? ["loft", "charge", "flick", "sdrive"] : ["flick", "sdrive", "punch"]; /* v361: nobody charges a spinner to push a single */
    } else if (L === "G") {
      if (ln === "off") C = loft ? ["loft", "rsweep", "cut", "charge", "drive"] : ["drive", "cut", "punch", "rsweep", "sdrive", "late_cut"];
      else if (ln === "leg" || dir === "leg") C = prof.sweep ? (loft ? ["slog_sweep", "charge", "sweep", "pull", "flick"] : ["sweep", "flick", "pull", "sdrive", "punch"]) : (loft ? ["loft", "pull", "charge", "flick"] : ["flick", "pull", "punch", "sdrive"]);
      else C = loft ? ["loft", "slog_sweep", "charge", "pull", "sdrive"] : ["sdrive", "flick", "sweep", "punch"];
    } else {
      C = ln === "off" ? ["cut", "punch", "rsweep", "late_cut"] : (loft ? ["pull", "slog_sweep", "loft", "punch"] : ["pull", "punch", "flick", "sweep"]);
    }
  }
  const valid = C.filter(c => shotLevel(c, del, zone, ln, sp, prof) >= 1);
  if (!valid.length) return "def";
  const rec = Array.isArray(recent) ? recent : [];
  const last1 = rec.length ? rec[rec.length - 1] : null;
  const last2 = rec.length > 1 ? rec[rec.length - 2] : null;
  const weights = {};
  valid.forEach((c, idx) => {
    let w = Math.max(2, 12 - idx * 2);
    if (c === last1) w *= 0.22;
    if (c === last2) w *= 0.48;
    if (sp && (c === "sweep" || c === "slog_sweep" || c === "rsweep" || c === "drive" || c === "cut")) w *= 1.25;
    if (sp && c === "charge") w *= (L === "F" && (prof.spinHitter || prof.power)) ? 0.95 : L === "F" ? .55 : .28;
    if (c === "charge" && Array.isArray(rec) && rec.slice(-2).includes("charge")) w *= 0.12; /* v361: stepping out is for a flighted ball, mostly by good players of spin; the AI was charging every spinner (wickets galore) */
    weights[c] = w;
  });
  return pickW(weights) || valid[0];
}

/* v449: real-life arrival shift (+ = towards batter's off side, - = into batter's pads), accounting for Leg-Spin/SLA vs Off-Spin/Chinaman & Batter Handedness */
function arrShift(m, bowl, ay, batId) {
  const ch = m && m.ch; if (!ch) return 0;
  const sp = isSpin(bowl), sw = ch.sw || "", vt = ch.vtype || ch.bowl || "";
  const innC = cur(m);
  const bId = batId != null ? batId : (innC ? innC.st : null);
  const batLh = bId != null && STY(bId) ? !!STY(bId).lh : false;
  if (sp) {
    if (vt === "arm" || sw === "arm") return 0;
    const bNm = P[bowl] ? P[bowl][0] : "";
    const stockTurnsAwayFromRHB = _LEG_SPIN.has(bNm) || _SLA_SPIN.has(bNm);
    const isReverseVar = sw === "turnAway" || vt === "googly" || vt === "carrom";
    // For RHB: leg-spin/SLA stock turns away (+), googly turns in (-); off-spin/chinaman stock turns in (-), carrom/googly turns away (+)
    let away = stockTurnsAwayFromRHB ? !isReverseVar : isReverseVar;
    if (batLh) away = !away; // Opposite turn direction relative to a left-handed batter's off/leg side!
    return away ? 0.17 : -0.17;
  }
  if (ay != null && ay >= 0.58) return 0; /* short balls: no time to swing */
  if (vt === "wobble" || sw === "wobble") return (ch._wobDir || 1) * 0.13;
  if (sw === "out") return 0.16;
  if (sw === "in") return -0.16;
  if (sw === "legc" || vt === "legc") return batLh ? -0.16 : 0.16;
  if (sw === "offc" || vt === "offc") return batLh ? 0.16 : -0.16;
  return 0;
}
/* a batter never cuts a ball that is arriving on the stumps: he punches or drives it (and pulls / flicks it if it comes into the pads) */
/* the right shot for the LENGTH (cricket coaching basics): cuts and pulls need a ball short enough to rock back to, drives need it pitched up,
   a head-high bouncer is ducked / hooked / upper-cut, never 'punched'. Keeps the side of the field the batter chose. */

/* v298 DIRECTION vs BALL: is the way the person chose to hit this ball a cricket shot? (+ off side, angle 0 = keeper, 180 = straight down the ground)
   2 = textbook, 1 = fine, 0 = risky / against the line, -1 = wrong (bowled, lbw, leading edge, top edge) */
function dirFit(wang, ay, eAx, sp, pwr, sh) {
  if (wang == null || !isFinite(wang) || ay == null || !isFinite(ay)) return 1;
  const a = ((wang % 360) + 360) % 360, hard = pwr === "hard";
  if (ay < 0.03) return (a >= 15 && a < 106) ? 0 : 2; /* a full toss: put it away anywhere but square on the off side */
  const L = sp ? (ay < 0.16 ? "Y" : ay < 0.30 ? "F" : ay < 0.46 ? "G" : "S") : (ay < 0.15 ? "Y" : ay < 0.35 ? "F" : ay < 0.60 ? "G" : ay < 0.80 ? "S" : "B");
  const offB = eAx > 0.16, wideB = eAx > 0.30, padB = eAx < -0.05, stumps = !offB && !padB;
  const isYorkSpec = sh === "heli" || sh === "scoop" || sh === "ramp";
  if (sp && (sh === "rsweep" || sh === "switch") && a >= 15 && a < 156 && (L === "F" || L === "G")) return 2; /* v528: reverse sweep vs spin intentionally targets off/point/third man */
  if (a >= 15 && a < 62) { /* third man: late cut / dab / upper cut */
    if (L === "Y") return (wideB && !hard) ? 1 : -1; if (L === "F") return wideB ? 1 : 0;
    if (L === "G") return eAx < 0.10 ? -1 : 1; return (L === "S" || L === "B") && offB ? 2 : (padB ? -1 : 0);
  }
  if (a >= 62 && a < 106) { /* point: cut / square drive */
    if (L === "Y") return (wideB && !hard) ? 1 : -1; if (L === "F") return wideB ? 2 : offB ? 1 : 0;
    if (L === "G") return eAx < 0.08 ? -1 : offB ? 2 : 0; return offB ? 2 : (padB ? -1 : 0);
  }
  if (a >= 106 && a < 156) { /* cover: cover drive / inside-out loft */
    if (padB) return sp && L === "F" ? 0 : -1; if (L === "B") return -1; if (L === "S") return hard ? 0 : 1;
    if (L === "Y") return eAx < 0.05 ? 0 : 1; return offB ? 2 : 1;
  }
  if (a >= 156 && a <= 204) { /* straight down the ground */
    if (L === "B") return hard ? 0 : 1; if (L === "S" && !sp) return hard ? 0 : 1;
    if (L === "Y" && hard && !isYorkSpec) return 0;
    if (wideB || (eAx > 0.22 && a > 184)) return hard ? 0 : 1;
    return 2;
  }
  if (a > 204 && a < 285) { /* midwicket / square leg: flick, pull, sweep, slog */
    if (wideB) return sp ? 0 : -1; if (offB) return sp ? 1 : 0;
    if (L === "Y") return (hard && !isYorkSpec) ? 0 : 2; if (L === "F") return sp ? 2 : 1; return 2;
  }
  /* fine leg: glance, paddle, scoop, hook */
  if (offB) return -1; if (L === "G" && !sp && eAx > 0.08) return 0; if (L === "G" && !sp && stumps) return 1; return 2;
}
function lengthSanity(sh, ay, ax, sp) {
  if (!sh || ay == null || !isFinite(ay)) return sh;
  const L = ay < 0.18 ? "Y" : ay < 0.34 ? "F" : ay < 0.58 ? "G" : (sp || ay < 0.76) ? "S" : "B", up = L === "Y" || L === "F", wide = ax != null && ax > 0.25;
  if ((sh === "cut" || sh === "late_cut") && up) return "drive"; /* a full ball with width is square-driven, not cut (v291: restored) */
  if (sh === "upper_cut" && L !== "B" && !(L === "S" && wide)) return up ? "drive" : "cut";
  if (sh === "pull" && (up || (!sp && L === "G" && ay < 0.5))) return "flick"; /* can't pull a ball you could drive */
  if (sh === "hook" && L !== "B") return L === "S" || (L === "G" && ay >= 0.5) ? "pull" : "flick";
  if (!sp && (L === "S" || L === "B") && /^(drive|sdrive|off_drive|on_drive|inside_out)$/.test(sh)) return L === "B" ? (wide ? "upper_cut" : "def") : wide ? "cut" : "punch";
  if (!sp && L === "B" && sh === "loft") return wide ? "upper_cut" : "hook";
  if (sh === "punch" && L === "B") return wide ? "upper_cut" : "def";
  return sh;
}
function noCutOnStumps(sh, ax, zone, pwr) {
  if (ax == null || !isFinite(ax) || ax >= 0.12) return sh;
  if (sh !== "cut" && sh !== "late_cut" && sh !== "upper_cut") return sh;
  const z = String(zone || "");
  const short = /bounce|short|^B$|^S$/.test(z);
  if (ax < -0.05) return short ? (pwr === "hard" ? "pull" : "punch") : "flick";
  return short ? "punch" : (pwr === "hard" ? "loft" : "drive");
}
function tidy620(sh, bat, bowl, del, zone, pwr, wang) { // v620: a few picks that did not suit the aim
  if (wang == null || !isFinite(Number(wang)) || shotProf(bat).tail) return sh; const a = ((Number(wang) % 360) + 360) % 360, sp = isSpin(bowl), z = typeof zone === "number" ? (sp ? (zone < .16 ? "york" : zone < .30 ? "full" : zone < .46 ? "good" : "short") : lenZone(zone)) : zone, L = ballKind(del, z, sp)[0];
  if (sp && L === "S" && sh === "loft" && a >= 222 && a <= 320) return "pull";
  if (sh === "upper_cut" && a >= 118 && a < 205) return L === "B" ? (a >= 165 ? "pull" : sh) : a >= 150 ? "loft" : "punch";
  if (sh === "cut" && a >= 126 && a < 215) return "punch";
  return sh;
}
function autoShotFromWheel(bat, bowl, del, zone, ln, ax, pwr, wang) { return noCutOnStumps(tidy620(autoShotFromWheel0(bat, bowl, del, zone, ln, ax, pwr, wang), bat, bowl, del, zone, pwr, wang), ax, typeof zone === "number" ? (zone >= 0.58 ? "short" : "good") : zone, pwr); }
function autoShotFromWheel0(bat, bowl, del, zone, ln, ax, pwr, wang) {
  if (pwr === "leave") return "leave";
  if (pwr === "def") return "def";
  const sp = isSpin(bowl), prof = shotProf(bat);
  // Normalize parameters if called as (bat, bowl, del, ay, ax, ln, pwr, wang)
  if (typeof zone === "number" && isFinite(zone)) {
    const ayNum = zone, axNum = (typeof ln === "number" && isFinite(ln)) ? ln : null, lnStr = typeof ax === "string" ? ax : null;
    zone = sp ? (ayNum < 0.16 ? "york" : ayNum < 0.30 ? "full" : ayNum < 0.46 ? "good" : "short") : lenZone(ayNum);
    ax = axNum;
    ln = lnStr || (axNum != null ? (axNum > 0.12 ? "off" : axNum < -0.12 ? "leg" : "st") : "off");
  }
  const [L, gg] = ballKind(del, zone, sp);
  const loft = (pwr === "hard") && canSix(bat), soft = pwr === "rot";
  const a = ((Number(wang) % 360) + 360) % 360;
  const isSlowPace = !sp && del === "slow" && L !== "S" && L !== "B"; /* a slower ball is driven, not upper-cut */
  const isLegBall = ln === "leg" || (ax != null && isFinite(ax) && ax < -0.05);
  const isMiddleOrLegYorker = L === "Y" && (isLegBall || (ax != null && isFinite(ax) && ax < 0.08));

  // Hard Real-Cricket Physics: On a leg-side yorker (or middle-leg blockhole yorker), a batter CANNOT play a Cover Drive or Cut!
  if (isMiddleOrLegYorker && a >= 15 && a < 156) {
    if (isLegBall) return (loft && prof.heli) ? "heli" : (a >= 115 ? "sdrive" : "flick");
    return "sdrive";
  }
  // On any leg-stump delivery (isLegBall), off-side drives/cuts are cramped by the pads -> play sdrive / flick / punch / pull
  if (isLegBall && a >= 15 && a < 156) {
    if (sp && prof.rsweep && !soft && L !== "S" && a < 115) return "rsweep";
    if (L === "B" || L === "S") return a < 110 ? "punch" : (soft ? "punch" : "pull");
    if (L === "F") return loft ? "loft" : (a >= 118 ? "sdrive" : "flick");
    return a >= 118 ? "sdrive" : "punch";
  }

  // 1. Third Man / Late Dab sector (15..62 deg)
  if (a >= 15 && a < 62) {
    if (prof.tail) return (L === "F" || L === "Y") ? "sdrive" : "cut";
    if (sp) return (prof.rsweep && !soft && L !== "S") ? "rsweep" : "late_cut";
    if (isSlowPace) return soft ? "late_cut" : "drive";
    if (L === "Y") return "late_cut"; // a yorker outside off is dug out and steered down to third man, never driven straight
    if (L === "F") return loft ? ((prof.ramp || prof.scoop) && a < 38 ? "ramp" : "upper_cut") : "late_cut"; // lofted behind point: sliced / upper-cut (or ramped), not a straight-bat drive
    return (L === "B" || (L === "S" && loft)) ? "upper_cut" : "late_cut";
  }
  // 2. Point / Square Cut sector (62..106 deg)
  if (a >= 62 && a < 106) {
    if (prof.tail) return (L === "F" || L === "Y") ? "sdrive" : "cut";
    if (sp) {
      if (L === "F" && prof.rsweep && loft) return "rsweep";
      if ((L === "F" || L === "Y") && !loft && (ax == null || ax < 0.18)) return "drive";
      return "cut";
    }
    if (isSlowPace) return loft ? "loft" : "drive";
    if (L === "Y") return (ax != null && ax >= 0.28 && soft) ? "late_cut" : "drive";
    if (L === "B" || (L === "S" && loft)) return "upper_cut";
    if (L === "F") return loft ? "loft" : "drive";
    if (ln === "leg" && L === "G") return "punch";
    return "cut";
  }
  // 3. Cover / Extra Cover sector (106..156 deg)
  if (a >= 106 && a < 156) {
    if (sp) {
      if (L === "S") return loft ? (prof.tail ? "cut" : "inside_out") : ((ln === "leg" || (a >= 118 && (ax == null || ax <= 0.26))) ? "punch" : "cut");
      return loft ? (a >= 114 && !prof.tail ? "inside_out" : "loft") : "drive";
    }
    if (L === "B") return prof.tail ? "cut" : (loft ? "upper_cut" : "punch");
    if (L === "S") return (ln === "off" && (a < 118 || (ax != null && ax > 0.26))) ? (loft && !prof.tail ? "upper_cut" : "cut") : "punch";
    if (L === "Y") return (ax != null && ax < 0.08) ? "sdrive" : "drive";
    return loft ? (a >= 114 && !prof.tail ? "inside_out" : "loft") : "drive";
  }
  // 4. Straight Down the Ground / Long-Off / Long-On sector (156..220 deg)
  // Never select a cross-batted Pull or Sweep when the user drags straight down toward Straight / Long-On!
  if (a >= 156 && a <= 220) {
    /* mid-off / straight / mid-on each get their own drive */
    const sdir = a < 168 ? "off_drive" : a <= 194 ? "sdrive" : "on_drive";
    if (sp) {
      if (L === "S") return loft ? "pull" : "punch"; // a short ball is pulled over mid-on, not loft-driven
      if (loft) return (!gg && !prof.tail) ? "charge" : "loft";
      return sdir;
    }
    if (L === "Y") return (loft && prof.heli) ? "heli" : sdir;
    if (L === "B" || L === "S") return loft ? (a < 176 ? "upper_cut" : "pull") : "punch"; // short ball hit hard straight-ish: pulled over mid-on (or upper-cut over mid-off)
    return loft ? "loft" : sdir;
  }
  // 5. Deep Mid-Wicket / Cow Corner sector (220..250 deg)
  if (a > 220 && a < 250) {
    if (sp) {
      if (L === "S") return a >= 232 ? "pull" : (loft ? "loft" : "flick");
      if (loft) return (prof.sweep && !gg && a >= 226) ? "slog_sweep" : (!prof.tail && !gg ? "charge" : "loft");
      return "flick";
    }
    if (L === "Y" || L === "F") return (loft && prof.heli) ? "heli" : loft ? (ln !== "leg" ? "loft" : "flick") : (a < 234 && ln !== "leg" ? "on_drive" : "flick");
    if (L === "B") return (loft && !prof.tail) ? "hook" : "pull";
    if (L === "S") return soft ? "flick" : "pull";
    return (loft && ln !== "leg") ? "loft" : "flick";
  }
  // 6. Midwicket / Square Leg sector (248..298 deg)
  if (a >= 248 && a < 298) {
    if (sp) {
      if (L === "S") return "pull";
      /* a full ball on the pads is whipped off the toes (or lofted over midwicket), not swept: sweeping a full one on leg stump is how batters get lbw / bowled */
      if ((L === "Y" || L === "F") && (isLegBall || ax == null || !isFinite(ax) || ax < .1)) return loft && !gg && !prof.tail ? "charge" : "flick";
      if (prof.sweep) return (loft && !gg) ? "slog_sweep" : "sweep";
      return (!prof.tail && loft && !gg) ? "charge" : "flick";
    }
    if (L === "B") return (loft && !prof.tail) ? "hook" : "pull";
    if (L === "S") return "pull";
    if ((L === "Y" || L === "F") && loft && prof.heli) return "heli";
    return "flick";
  }
  // 7. Fine Leg / Scoop / Fine Sweep sector (298..360 or 0..15 deg)
  if (sp) {
    if (L === "S") return "pull";
    if ((L === "Y" || L === "F") && (isLegBall || ax == null || !isFinite(ax) || ax < .1)) return "flick"; // glanced fine off the pads
    if (prof.sweep) return (loft && !gg) ? "slog_sweep" : "sweep";
    return "flick";
  }
  /* the scoop is a deliberate big shot over the keeper: only a hard drag fine behind the stumps; a normal drag down to fine leg is a glance */
  if ((L === "Y" || L === "F") && (prof.scoop || prof.ramp) && loft && (a >= 328 || a < 15)) return "scoop";
  if (L === "B") return (loft && !prof.tail) ? "hook" : "pull";
  if (L === "S") return "pull";
  return (soft || !loft) && a >= 312 ? "leg_glance" : "flick";
}

const tailCut620 = (sh, bat) => sh === "upper_cut" && shotProf(bat).tail ? "cut" : sh; // v620: a pure bowler has no upper cut
function pickRealShot(bat, bowl, del, zone, ln, ax, side, pwr, rawShot, wang) { return tailCut620(noCutOnStumps(pickRealShot0(bat, bowl, del, zone, ln, ax, side, pwr, rawShot, wang), ax, zone, pwr), bat); }
function pickRealShot0(bat, bowl, del, zone, ln, ax, side, pwr, rawShot, wang) {
  if (pwr === "leave" || rawShot === "leave") return "leave";
  if (pwr === "def" || rawShot === "def") return "def";
  const sp = isSpin(bowl), prof = shotProf(bat), [L, gg] = ballKind(del, zone, sp);
  const loft = pwr === "hard" && canSix(bat), soft = pwr === "rot" || pwr === "def";

  // 1. Explicit shot chip chosen by user (e.g. "pull", "cut", "sweep", "sdrive", "drive", "flick", "heli", "scoop"):
  // Honor the exact shot family they selected (so wrong-line cuts/drives on leg stump are punished in tacMul instead of silently auto-saved!),
  // while applying contextual power/length upgrades (pull -> hook on bouncer, cut -> upper_cut, sweep -> slog_sweep, sdrive -> charge/loft).
  if (rawShot && !["offshot", "loft", "legshot", "fineshot", "auto"].includes(rawShot)) {
    const cand = rawShot === "ramp" ? "scoop" : rawShot;
    if (cand === "pull" && L === "B" && loft && !sp && !prof.tail) return "hook";
    if (cand === "cut" && (L === "B" || (L === "S" && loft)) && !sp && !prof.tail) return "upper_cut";
    if (cand === "sweep" && loft && sp && !gg && !prof.tail) return "slog_sweep";
    if (cand === "sdrive" && loft) return (sp && !gg && (L === "F" || L === "G") && !prof.tail) ? "charge" : "loft";
    return cand;
  }
  if (wang != null && isFinite(Number(wang))) {
    return autoShotFromWheel(bat, bowl, del, zone, ln, ax, pwr, Number(wang));
  }
  if (rawShot === "fineshot" && soft) return "def";

  // 2. 4-button Pro Tactics click ("offshot", "loft", "legshot", "fineshot"): branch on the clicked button FIRST so the batter never takes a different side/shot!
  if (rawShot === "offshot") {
    if (!sp) {
      if (L === "Y") return "drive";
      if (L === "S" || L === "B" || L === "W") return loft ? "upper_cut" : "cut";
      if (L === "G" && ((ax != null && ax > 0.28) || del === "wide")) return "cut";
      return "drive";
    }
    if (L === "S" && !loft) return "cut";
    if (L === "G" && ax != null && ax > 0.34 && !loft) return "cut";
    return "drive";
  }
  if (rawShot === "loft") {
    if (!sp) {
      if (L === "Y") return (loft && prof.heli && ln !== "off") ? "heli" : (soft ? "def" : (loft ? "loft" : "sdrive"));
      if (L === "F") return (loft && prof.heli && ln === "leg") ? "heli" : (loft ? "loft" : "sdrive");
      if (L === "S" || L === "B") return loft ? "loft" : "punch";
      return loft ? "loft" : "sdrive";
    }
    if (loft && !gg && L !== "S") return "charge";
    if (L === "S" && !loft) return "punch";
    return loft ? "loft" : "sdrive";
  }
  if (rawShot === "legshot") {
    if (!sp) {
      if (L === "Y" || L === "F") return (loft && prof.heli && ln !== "off") ? "heli" : "flick";
      if (L === "S") return soft ? "flick" : "pull";
      if (L === "B") return loft ? "hook" : "pull";
      return "flick";
    }
    if (L === "S") return soft ? "flick" : "pull";
    if (L === "F" && prof.spinHitter && prof.sweep && !gg && loft) return "slog_sweep";
    return "flick";
  }
  if (rawShot === "fineshot") {
    if (sp) {
      if (ln === "off" && prof.rsweep) return "rsweep";
      return (loft && !gg) ? "slog_sweep" : "sweep";
    }
    if ((L === "Y" || L === "F") && ln !== "off" && (prof.scoop || prof.ramp)) return "scoop";
    if (ln === "off" || L === "W") return (L === "B" && loft) ? "upper_cut" : "late_cut";
    return "def";
  }

  // 3. AI / Auto shot selection (no rawShot): strictly follow the Real-Cricket Ball -> Shot Map & Line Rule!
  const dir = side === "off" ? "off" : side === "leg" ? "leg" : (ln === "off" ? "off" : ln === "leg" ? "leg" : "straight");
  return bestShotFor(dir, del, zone, ln, sp, prof, loft);
}
const LZN = { ft: "full toss", york: "yorker", full: "full", good: "good length", short: "short of a length", bouncer: "bouncer" };
function doBowl(m, v, now) {
  const inn = cur(m), ws = bowlSkill(inn.bow), sp = isSpin(inn.bow), en = energy(inn, inn.bow), pp = v.pp == null ? .5 : v.pp;
  const ars = arsenal(inn.bow);
  const noSpecLen = !sp && ((v.y < .18 && !ars.includes("Y")) || (v.y > .66 && !ars.includes("B"))) ? 1.65 : 1;
  const sd = ((1 - v.acc) * .26 + (100 - ws) / 100 * .065 + (1 - en) * .20 + Math.max(0, pp - .5) * (sp ? .07 : .12)) * noSpecLen;
  const ySpec = !sp && v.y < .18 && special(inn.bow) && special(inn.bow).d === "york" ? .5 : 1; // Malinga / Bumrah land the yorker far more often than they miss it
  inn.en[inn.bow] = Math.max(.2, en - (sp ? .012 : .026));
  const keepExact = v.acc == null || v.acc >= 0.68;
  let x = keepExact ? v.x : (v.x + gauss() * sd * 0.35), y = keepExact ? v.y : (v.y + gauss() * sd * 0.35 * ySpec);
  if (v.y >= .04 && y < .04) y = v.y;
  y = clamp(y, 0, 1); x = clamp(x, -1.6, 1.6);
  if (v.d === "sbounce") y = Math.max(y, .78);
  if ((inn.bc || 0) >= 2 && v.y < .58) y = Math.min(y, .57); // two short balls already: scatter on a good-length ball shouldn't turn it into a bouncer no-ball
  const wd = x > 0.92 || x < -.78, tf = sp ? .65 + pp * .85 : 1;
  const noAirSwing = y >= .62 || v.d === "cseam" || v.d === "slow" || v.d === "knuckle" || v.d === "sbounce";
  const turn = v.d === "cseam" ? (v.swd === "in" ? -.32 : v.swd === "out" ? .32 : (rnd() - .5) * .34) /* off-cutter jags in, leg-cutter away */ : ((() => { /* v404: real spin direction by bowler type (off-spin / left-arm orthodox / leg-spin / chinaman) against THIS batter.
     + = turns away from the bat, - = turns in. Stock & flighted balls turn the natural way; googly / doosra / carrom go the OTHER way. */
    const away = sp ? turnsAway(inn.bow, inn.st) : false, nat = away ? 1 : -1;
    return v.d === "stock" ? .28 * nat : v.d === "flight" ? .20 * nat : (v.d === "googly" || v.d === "carrom") ? .32 * -nat : v.d === "arm" ? .04 * -nat : 0; })()) * tf;
  const _bsty = _STY0 ? _STY0(inn.bow) : null, _bLh = !!(_bsty && (_bsty.bowlLh != null ? _bsty.bowlLh : _bsty.lh));
  const sw = (!sp && !noAirSwing && (v.d === "swing" || v.d === "fast")) ? (v.swd === "in" ? -.34 : v.swd === "out" ? .34 : 0) : (sp && v.d === "arm" ? (_bLh ? -.14 : .14) : 0);
  const kph = sp ? Math.round((v.d === "arm" ? 96 : v.d === "flight" ? 81 : 88) + pp * 9 + (ws - 80) * .25 + (rnd() - .5) * 3)
    : Math.round(((v.d === "slow" || v.d === "knuckle" || v.d === "sbounce") ? 118 : v.d === "cseam" ? 131 : 139) + pp * 11 + (ws - 80) * .35 + (rnd() - .5) * 4);
  let nb = false; if (!wd && !sp && (lenZone(y) === "bouncer" || y >= 0.80)) { inn.bc = (inn.bc || 0) + 1; if (inn.bc > 2) nb = true; }
  m.dv = { d: v.d, vtype: v.vtype || v.d, x: +x.toFixed(3), y: +y.toFixed(3), tx: v.x, ty: v.y, ft: y < .03, acc: +v.acc.toFixed(2), wd, nb, kph, T: SK_T[v.d] * (sp ? 1 : (1 - (ws - 70) / 600) * (1.12 - pp * .24)), turn, sw, pp: +pp.toFixed(2) };
  if(v.manual34)manualBowl34.add(m.dv);
  { /* Flight and arrival line: swing fades with the ball's age, spin grips more on a dry or worn pitch,
       a seam-up ball nips a little off the pitch (most on green tops), bounce depends on the pitch, and an old ball reverses late into the pads */
    const cf = condF(m, inn), pt = m.pitch || "bal", vk = m.venue && m.venue.k;
    m.dv.vs = +(sp ? 1 : .4 + .8 * Math.min(1, cf.sw)).toFixed(2);
    m.dv.vt = +(sp ? Math.min(1.5, .65 + .45 * cf.tn) : 1).toFixed(2);
    m.dv.sn = !sp && v.d !== "cseam" && v.d !== "slow" && v.d !== "knuckle" && y > .16 && y < .62 ? +((Math.random() - .5) * .18 * cf.sm).toFixed(3) : 0;
    m.dv.bn = +((pt === "green" ? 1.12 : pt === "red" ? 1.14 : pt === "slow" ? .86 : pt === "dry" ? .92 : pt === "flat" ? 1.04 : 1) * (vk === "LSG" ? .92 : vk === "MI" || vk === "RCB" ? 1.05 : vk === "RR" || vk === "GT" ? 1.04 : 1)).toFixed(2);
    if (!sp && !wd && y < .5 && revSwing(m, inn, inn.bow) && Math.random() < .6) m.dv.rv = 1;
  }
  if (m.sp > 1) { m.dv.T = +(m.dv.T / m.sp).toFixed(3); m.dv.pre = Math.round(SK_PRE / m.sp); } // sped-up computer match
  if (wd) return resolveSkill(m, now, { leave: true, e: 0, dir: "straight" });
  ask(m, "hit", now, (m.dv.pre || SK_PRE) + m.dv.T * 1000 + 7000);
}
function aiBowl(m, inn) {
  const d0 = aiDelivery(m, inn), ws = bowlSkill(inn.bow), ars = arsenal(inn.bow), sp = isSpin(inn.bow);
  const kFld = inn.spots ? spotStats(inn.spots) : null;
  const offBias = kFld && (kFld.offD + kFld.offI > kFld.legD + kFld.legI + 1) ? .24 : kFld && (kFld.legD + kFld.legI > kFld.offD + kFld.offI + 1) ? -.08 : .15;
  const side = () => clamp(offBias + gauss() * .16, -.32, .55);
  const map = { york: ["fast", .08], bounce: ["fast", .88], good: ["fast", .48], slow: ["slow", .42], wide: ["fast", .45], stock: ["stock", .36], flight: ["flight", .22], arm: ["arm", .34], googly: ["googly", .35] }[d0] || ["fast", .45];
  let d = map[0], y = sp ? clamp(map[1] + gauss() * .04, .12, .52) : (map[1] + gauss() * .03); const vu = inn.vu || {};
  if (!sp && d === "fast" && rnd() < .42) {
    if (ars.includes("O") || ars.includes("I")) d = "swing";
    else if (ars.includes("C") || ars.includes("L")) d = "cseam";
  }
  if (!tactical35.has(m) && rnd() < ({ easy: .04, hard: .22, legend: .26 }[m.lvl] || .1)) {
    const vk = sp ? (ars.includes("K") ? "carrom" : null) : (ars.includes("S") && rnd() < .55 ? "knuckle" : ars.includes("B") ? "sbounce" : null);
    if (vk && (vu[inn.bow + ":" + vk] || 0) < SK_VAR[vk]) { d = vk; if (vk === "sbounce") y = .85; }
  }
  const setH = inn.bt[inn.st] && inn.bt[inn.st].b > 8 && inn.B >= TB(m, inn) * .75 && smartT(m, inn.bowl);
  const swd = !sp ? (ars.includes("O") && !ars.includes("I") ? "out" : ars.includes("I") && !ars.includes("O") ? "in" : offBias > .12 ? "out" : "in") : (rnd() < .5 ? "in" : "out");
  return { d, x: d0 === "wide" ? .8 : tactical35.has(m) ? clamp((m.aiLine==="off"?.25:0)+gauss()*.075,-.3,.49) : d0 === "york" && setH && rnd() < .45 ? .72 /* wide yorker */ : side(), y, acc: clamp(.5 + ws / 100 * .4 + rnd() * .12 + ({ easy: -.1, hard: .07, legend: .10 }[m.lvl] || 0), 0, 1), pp: clamp(.35 + rnd() * .4 + ({ easy: -.2, hard: .25, legend: .30 }[m.lvl] || 0), 0, 1), swd };
}
// End of the same flight curve used by skGeo, in normalized line units.
function arrivalLine14(dv) {
 if(dv.ft)return dv.x;
 const spin=["stock","flight","arm","googly","carrom"].includes(dv.d);
 const turn=(dv.turn||0)*(dv.vt??1), swing=(dv.sw||0)*(dv.vs??1);
 return dv.x+((spin?.70*turn:.56*turn+(dv.sn||0))+.405*swing-(dv.rv?.095:0))/1.15;
}
function naturalDir(dv, sh) { const z = lenZone(dv.y), x = arrivalLine14(dv) - (sh || 0) * 1.4; /* line relative to where the batter stands */ if (z === "short" || z === "bouncer") return x > .45 ? "off" : "leg"; return x > .3 ? "off" : x < -.3 ? "leg" : "straight"; }
function aiHit(m, inn) {
  const dv = m.dv, sk = effBatRating(m, inn, inn.st), wsk = effBowlRating(m, inn, inn.bow), it = aiIntent(m, inn), humAuto = !!(m.aiT && m.aiT[inn.bat] === false) /* v405: a PERSON's team on Auto-AI bats at Normal level, never Legend */;
  let sd = Math.max(76, 200 - (sk - 50) * 2.1 + (wsk - 82) * 1.8) * (humAuto ? 1 : ({ easy: 1.3, hard: .82, legend: .76 }[m.lvl] || 1));
  /* v405: the computer batter no longer reads every variation for free. Googly / carrom / slower / knuckle / cutters and the
     surprise bouncer can fool it - a weaker batter against a better bowler is fooled more often, like real cricket. A fooled
     batter plays the stock ball: his timing is much worse (more edges, mis-hits and wickets). */
  const VAR = { googly: 1, carrom: 1, slow: .8, knuckle: 1, offc: .7, legc: .7, sbounce: .6, cseam: .4, arm: .6 };
  if (VAR[dv.d]) { const fool = clamp((.34 - (sk - wsk) * .012) * VAR[dv.d], .05, .6); if (rnd() < fool) sd *= 1.8; } // computer skill + live form setting
  const z0 = lenZone(dv.y), set = (inn.bt[inn.st] || {}).b > 6, sp = isSpin(inn.bow), prof = shotProf(inn.st);
  if (dv.x > .95 && rnd() < .5) return { leave: true };
  if (dv.x > .65 && it !== "hard" && rnd() < (it === "def" ? .5 : .25)) return { leave: true }; // let the wide one go
  if (z0 === "bouncer" && !sp && rnd() < (it === "hard" ? .08 : set ? .2 : .35)) return { leave: true }; // duck under it
  let aiMv = 0;
  if (it !== "def") {
    if (sp) aiMv = rnd() < 0.24 ? -0.22 : rnd() < 0.48 ? 0.20 : 0;
    else if (rnd() < 0.28) aiMv = rnd() < 0.5 ? -0.20 : 0.20;
  }
  const rvRead = dv.rv ? clamp(0.45 + (sk - wsk) * 0.022, 0.15, 0.92) : 0; // only skilled/in-form batters pick late reverse swing completely
  const effX = dv.x + (dv.rv ? -.3 * (rnd() < rvRead ? 1 : 0.35) : 0) - aiMv * 1.1;
  const ln = effX > .16 ? "off" : effX < -.16 ? "leg" : "st";
  const pwr = it === "def" ? "def" : it === "hard" || (it === "agg" && rnd() < (wsk >= 88 ? .34 : .44)) ? "hard" : it === "neu" ? (rnd() < .45 ? "rot" : "neu") : "neu";
  const rec = (inn.shHist = inn.shHist || []);
  let sidePick = aiMv < -0.1 ? "off" : aiMv > 0.1 ? "leg" : (ln === "off" ? (rnd() < 0.72 ? "off" : "straight") : ln === "leg" ? (rnd() < 0.72 ? "leg" : "straight") : pick(["off", "leg", "straight"]));
  try {
    const acWB = _alphaCrWeightFor(m, inn.bat);
    if (acWB && acWB.PBZ && AlphaCr && AlphaCr.pickBatZone && Math.abs(aiMv) <= 0.1) {
      const bz = AlphaCr.pickBatZone(_acApi, m, inn, acWB, ln);
      if (bz && bz.pick) sidePick = bz.pick;
    }
  } catch (e) {}
  const tshot = bestShotFor(sidePick, dv.d, z0, ln, sp, prof, pwr === "hard", rec);
  rec.push(tshot); if (rec.length > 5) rec.shift();
  const ft = (tshot === "cut" || tshot === "late_cut" || tshot === "upper_cut" || tshot === "pull" || tshot === "hook" || tshot === "punch") ? "b" : "f";
  const dir = (tshot === "late_cut" || tshot === "upper_cut" || tshot === "rsweep") ? "third" : (tshot === "drive" || tshot === "cut") ? "off" : tshot === "scoop" ? "fine" : (tshot === "flick" || tshot === "pull" || tshot === "hook" || tshot === "sweep" || tshot === "slog_sweep" || tshot === "heli") ? "leg" : "straight";
  const lf2 = (pwr === "hard" || tshot === "loft" || tshot === "heli" || tshot === "scoop" || tshot === "hook" || tshot === "upper_cut" || tshot === "slog_sweep" || tshot === "charge") && tshot !== "def";
  return { e: gauss() * sd, dir, loft: lf2, pw: lf2 ? .95 : tshot === "def" ? .25 : .68, ft, tshot, mv: aiMv };
}
/* fielders (angle in degrees around the batter: 0 = behind him, 180 = straight past the bowler, + = off side; radius as a share of the boundary) */
const FPOS = {"trap":[[-90,0.93],[-25,0.92],[-130,0.5],[80,0.45],[115,0.45],[155,0.42],[-160,0.45],[20,0.5],[60,0.92]],"ring":[[25,0.5],[60,0.45],[85,0.45],[115,0.45],[150,0.42],[95,0.93],[-150,0.45],[-100,0.5],[-40,0.92]],"att":[[12,0.5],[22,0.5],[40,0.45],[80,0.45],[115,0.45],[155,0.42],[-155,0.42],[-110,0.45],[-20,0.92]],"bal":[[80,0.5],[115,0.48],[155,0.45],[-155,0.45],[-80,0.5],[70,0.92],[160,0.93],[-120,0.93],[-25,0.92]],"def":[[75,0.93],[115,0.93],[160,0.93],[-160,0.93],[-115,0.93],[-75,0.93],[30,0.5],[120,0.45],[-150,0.45]],"death":[[30,0.93],[80,0.93],[120,0.93],[165,0.93],[-165,0.93],[-120,0.93],[-25,0.93],[105,0.45],[-100,0.45]]};
const adiff = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
/* a believable direction for a strategy-mode ball, so the 3D view shows the ball going where the result makes sense:
   boundaries go into gaps between deep fielders, dots go at an inner fielder, catches go to a fielder (r = -1) */
function shotAng(fld, r, intent, z) {
  const F = (FPOS[fld] || FPOS.bal);
  if (r === -1) { const f = F[Math.floor(rnd() * F.length)]; return Math.round((f[0] + 360) % 360); }
  if (r === 0) { const inn = F.filter(f => f[1] < .75 && adiff(f[0], 0) > 50); if (rnd() < .3 || !inn.length) return Math.round(160 + rnd() * 40); const f = inn[Math.floor(rnd() * inn.length)]; return Math.round((f[0] + (rnd() - .5) * 10 + 360) % 360); }
  let best = 180, bs = -1e9;
  for (let k = 0; k < 14; k++) {
    const a = 20 + rnd() * 320, g = gaps(a, fld), front = Math.abs(a - 180) < 80 ? 1 : 0;
    const sc = r >= 6 ? g.deep + front * 25 + (z === "bounce" && Math.abs(a - 270) < 40 ? 20 : 0)
      : r === 4 ? g.deep + g.inner * .5 + (z === "bounce" && Math.abs(a - 270) < 50 ? 15 : 0)
      : r === 1 ? Math.min(g.inner, 30) * 2 - Math.abs(g.inner - 18) + rnd() * 10
      : g.inner + Math.min(g.deep, 25);
    if (sc > bs) { bs = sc; best = a; }
  }
  return Math.round(best);
}
/* one shot decides both where the 3D ball goes and what the commentary says
   angles: 0 = behind the batter, 90 = point, 180 = straight past the bowler, 270 = square leg */
const REG = { cover: [100, 150], straight: [160, 200], leg: [215, 285], point: [62, 100], third: [25, 58], fine: [295, 340] };
const REG_W = {
  bounce: { leg: 55, point: 15, fine: 15, straight: 5, third: 10 }, wide: { point: 40, cover: 35, third: 20, straight: 5 },
  york: { straight: 35, cover: 22, leg: 20, fine: 18, third: 5 }, full: { straight: 30, cover: 30, leg: 30, fine: 10 },
  good: { cover: 30, straight: 25, leg: 30, point: 10, fine: 5 }, slow: { leg: 45, straight: 35, cover: 20 },
  spin: { leg: 40, straight: 30, cover: 25, point: 5 }
};
function posName(a, deep) { // fielding position from the angle
  const d = ((a % 360) + 360) % 360;
  if (d < 20) return deep ? "third man" : "slip"; if (d < 58) return deep ? "third man" : "gully"; if (d < 100) return deep ? "deep point" : "point";
  if (d < 135) return deep ? "deep cover" : "cover"; if (d < 160) return deep ? "long-off" : "mid-off"; if (d < 200) return deep ? (d < 180 ? "long-off" : "long-on") : (d < 180 ? "mid-off" : "mid-on");
  if (d < 225) return deep ? "long-on" : "mid-on"; if (d < 255) return deep ? "deep midwicket" : "midwicket"; if (d < 295) return deep ? "deep square leg" : "square leg";
  return deep ? "fine leg" : "short fine leg";
}
function verbFor(reg, eff, sp, loft, sh) {
  if (sh === "heli") return pick(["whips the helicopter shot", "launches the helicopter whip"]);
  if (sh === "rsweep") return pick(["reverse-sweeps it", "plays the switch-hit"]);
  if (sh === "charge") return pick(["dances down the track and lofts it", "charges down the pitch and launches it"]);
  if (sh === "scoop" || sh === "ramp") return pick(["scoops it fine over the keeper", "ramps it over short fine leg"]);
  if (sh === "late_cut") return pick(["dabs it late past the keeper", "guides the late cut to third man"]);
  if (sh === "upper_cut") return pick(["upper-cuts it over the slips", "ramps the upper-cut over backward point"]);
  if (sh === "hook") return pick(["hooks it hard", "swivels and hooks it high"]);
  if (sh === "slog_sweep") return pick(["slog-sweeps it high", "drops to one knee and slog-sweeps it"]);
  if (sh === "sweep") return pick(["sweeps it hard", "gets down on one knee and sweeps it"]);
  if (sh === "loft") return loft ? pick(["launches the lofted drive", "lofts it high down the ground"]) : pick(["lofts it on the bounce", "chips the lofted drive into the outfield"]);
  if (sh === "flick") return loft ? pick(["whips it off the pads", "lofts the flick over midwicket"]) : pick(["flicks it off the pads", "clips it neatly off the legs", "whips it through midwicket"]);
  if (sh === "pull") return loft ? pick(["pulls it high", "muscles the pull shot"]) : pick(["pulls it hard", "swivels and pulls it"]);
  if (sh === "cut") return loft ? pick(["carves the cut shot", "slashes it over point"]) : pick(["cuts it hard", "cracks the square cut", "slaps it square"]);
  if (sh === "drive") return loft ? pick(["lofts it inside-out over cover", "launches the cover drive"]) : pick(["drives through the covers", "creams the cover drive"]);
  if (sh === "sdrive") return loft ? pick(["launches it straight down the ground", "lofts it back over the bowler"]) : pick(["drives it straight down the ground", "punches it back past the bowler"]);
  if (sh === "punch") return pick(["punches it off the back foot", "stands tall and punches it"]);
  const V = {
    cover: loft ? ["lofts it over extra cover", "goes inside-out over cover"] : ["drives through the covers", "punches it through cover"],
    straight: loft ? ["launches it straight back over the bowler", "goes down the ground, high and handsome"] : ["drives it straight down the ground", "punches it back past the bowler"],
    leg: eff === "bounce" ? (loft ? ["hooks it", "pulls it big"] : ["pulls it hard", "swivels and pulls"]) : sp ? (loft ? ["slog-sweeps it", "dances down and slogs it"] : ["sweeps it", "works it with the turn"]) : (loft ? ["clears the front leg and smashes it", "lofts it over midwicket"] : ["flicks it off the pads", "whips it through midwicket"]),
    point: eff === "bounce" ? ["upper-cuts it", "cuts it hard"] : loft ? ["slashes it over point", "carves it over backward point"] : ["cuts it", "slaps it square"],
    third: eff === "bounce" ? ["upper-cuts it over third man"] : ["runs it down to third man", "dabs it late"],
    fine: ["glances it fine", "tickles it down the leg side"]
  }[reg];
  return pick(V);
}
/* v362: where each shot can really go (degrees: 0 = behind the keeper, 90 = point, 180 = straight, 270 = square leg) */
const SHOT_DIR = { midwicket:[[206,272]], late_cut: [[5, 75]], cut: [[45, 125]], upper_cut: [[15, 115]], rsweep: [[35, 125]], switch: [[35, 140]], drive: [[80, 168]], inside_out: [[85, 165]], off_drive: [[135, 190]], punch: [[85, 220]], sdrive: [[145, 215]], on_drive: [[175, 240]], loft: [[75, 285]], charge: [[85, 280]], heli: [[175, 295]], flick: [[190, 310]], pull: [[200, 325]], hook: [[210, 350]], sweep: [[215, 348]], slog_sweep: [[210, 305]], leg_glance: [[265, 360]], ramp: [[295, 360], [0, 45]], scoop: [[295, 360], [0, 35]] };
const shotFitsDir = (sh, a) => !SHOT_DIR[sh] || SHOT_DIR[sh].some(([lo, hi]) => a >= lo && a <= hi);
function shotForDir(a, zone, sp, big, prof, bs) { /* the natural shot for a direction, given the length and whether he went big */
  const sh = zone === "short" || zone === "bouncer" || zone === "bounce", B = zone === "bouncer" || zone === "bounce", full = zone === "york" || zone === "full" || zone === "ft";
  prof = prof || {}; bs = bs || {};
  if (a < 15 || a >= 345) return big ? ((prof.scoop || bs.ramp || full) ? "scoop" : a < 15 ? "upper_cut" : "hook") : a < 15 ? "late_cut" : "leg_glance";
  if (a < 60) return big ? (full ? "loft" : "upper_cut") : "late_cut";
  if (a < 100) return (B || (sh && big)) ? "upper_cut" : full ? (big ? "loft" : a < 76 ? "late_cut" : "drive") : "cut"; /* v450: a yorker or full ball can never be cut or upper-cut */
  if (a < 150) return big ? (sh && !full ? "upper_cut" : "loft") : sh ? (a < 125 ? "cut" : "punch") : "drive";
  if (a <= 210) return big ? (sp && !sh ? "charge" : "loft") : sh ? "punch" : "sdrive";
  if (a < 240) return big ? (sh && !full ? "pull" : "loft") : sh ? "pull" : "on_drive";
  if (a < 300) return (sh && !full) ? (B && big ? "hook" : "pull") : (sp && prof.sweep !== false && !full && a >= 250) ? (big ? "slog_sweep" : "sweep") : big ? (full ? "heli" : a < 285 ? "loft" : "flick") : "flick";
  return (B && !full) ? "hook" : big ? (full ? ((prof.scoop || bs.ramp) ? "scoop" : "flick") : (sp && prof.sweep !== false) ? "slog_sweep" : (prof.scoop || bs.ramp) ? "scoop" : "hook") : (sp && !full) ? "sweep" : "leg_glance";
}
const SHOT_REG = { midwicket:"leg",inside_out:"cover", off_drive: "straight", on_drive: "straight", leg_glance: "fine", drive: "cover", sdrive: "straight", loft: "straight", charge: "straight", punch: "straight", flick: "leg", pull: "leg", hook: "leg", sweep: "leg", slog_sweep: "leg", heli: "leg", cut: "point", upper_cut: "point", rsweep: "point", late_cut: "third", ramp: "fine", scoop: "fine", def: "straight" };
const SLOT_MAP = {};
if (typeof SLOTS !== "undefined" && Array.isArray(SLOTS)) {
  SLOTS.forEach(([n, dx, dy]) => {
    const ang = ((Math.atan2(-dx, -(64 + dy)) * 180 / Math.PI) + 360) % 360;
    const rad = Math.hypot(dx, dy) / 176;
    SLOT_MAP[n] = [ang, rad > 0.62 ? 0.92 : 0.46];
  });
}
/* how open a field is: for the regions a batter scores in (weighted), is there a deep fielder guarding it (boundaries), and how many inner fielders cover it (singles and dots) */
const inReg = (a, lo, hi) => { const d = ((a % 360) + 360) % 360; return d >= lo && d <= hi; };
/* v521: penalize odd fielder clusters, double-stacked rays, lopsided 7-2 splits, and huge (>65 deg) non-keeper gaps */
function fieldSpreadPen(spArr) {
  if (!Array.isArray(spArr) || spArr.length !== 9) return 0;
  const angs = [];
  let offN = 0, legN = 0;
  for (const n of spArr) {
    const s = SLOT_MAP[n];
    if (!s) continue;
    angs.push(s[0]);
    if (s[0] > 180) legN++; else offN++;
  }
  if (angs.length < 9) return 0;
  angs.sort((a, b) => a - b);
  let pen = 0;
  // 1. Penalize wide gaps outside the keeper arc (315 deg -> 45 deg behind stumps)
  for (let i = 0; i < angs.length; i++) {
    const a = angs[i], b = angs[(i + 1) % angs.length];
    const gap = (b - a + 360) % 360;
    const isKeeperArc = (i === angs.length - 1) && a >= 285 && b <= 65;
    const limit = isKeeperArc ? 115 : 62;
    if (gap > limit) pen += (gap - limit) * 0.0085;
    if (gap < 15) pen += (15 - gap) * 0.012; // avoid double-stacking two fielders on the same ray
  }
  // 2. Keep a realistic off/leg balance (at least 3 fielders on each side)
  if (offN < 3) pen += (3 - offN) * 0.25;
  if (legN < 3) pen += (3 - legN) * 0.25;
  return pen;
}
function fieldRead(F, W) {
  let open = 0, cov = 0, tw = 0;
  for (const g in W) { const [lo, hi] = REG[g]; tw += W[g]; let deep = false, inn = 0; for (const f of F) { if (inReg(f[0], lo - 18, hi + 18)) { if (f[1] > .6) deep = true; else inn++; } } if (!deep) open += W[g]; cov += W[g] * Math.min(1, inn / 2); }
  return { open: open / Math.max(1, tw), cov: cov / Math.max(1, tw) };
}
function spotsToF(spots, fld) {
  if (spots && spots.length === 9) {
    const out = spots.map(n => SLOT_MAP[n]).filter(Boolean);
    if (out.length === 9) return out;
  }
  return FPOS[fld || "bal"] || FPOS.bal;
}
function planShot(m, inn, bat, eff, intent, r, sp, isDropped) {
  const fld = inn.fld || "bal", F = spotsToF(inn.spots, fld), W = REG_W[sp ? "spin" : eff] || REG_W.good;
  const rawSh = m.tac && m.ch && m.ch.shot ? m.ch.shot : null, sh = (r >= 6 && (rawSh === "punch" || rawSh === "sdrive")) ? "loft" : (r >= 6 && rawSh === "sweep") ? "slog_sweep" : rawSh, sReg = sh && SHOT_REG[sh] ? SHOT_REG[sh] : null;
  const uAng = (m.tac && m.ch && m.ch.wang != null && isFinite(m.ch.wang)) ? (((Number(m.ch.wang) % 360) + 360) % 360) : null;
  if (isDropped) {
    if (uAng != null) {
      const a = Math.round(((uAng + (rnd() - .5) * 6) + 360) % 360);
      return { ang: a, txt: r === 0 ? `skies it toward ${posName(a, false)}, no run` : `skies it high toward ${posName(a, true)} for ${r === 1 ? "a single" : r + " runs"}` };
    }
    const reg0 = sReg || pickW(W), [loD, hiD] = REG[reg0] || [160, 200];
    const inR = F.filter(f => { const d = (f[0] + 360) % 360; return d >= loD - 22 && d <= hiD + 22; });
    const f = inR.length ? pick(inR) : pick(F);
    const a = Math.round(((f ? f[0] : (loD + hiD) / 2) + (rnd() - .5) * 8 + 360) % 360);
    const deep = f ? f[1] > .75 : r > 0;
    return { ang: a, txt: r === 0 ? `skies it toward ${posName(a, deep)}, no run` : `skies it high toward ${posName(a, deep)} for ${r === 1 ? "a single" : r + " runs"}` };
  }
  if (r === 0 && m.ch && m.ch._ph && (m.ch._ph.o === "d" || m.ch._ph.miss) && uAng != null) { const h = m.ch._ph, p = h.f && h.f.bow ? "the bowler" : posName(uAng, false); return h.miss ? { kp: 1, ang: 3, txt: pick(["beaten! Through to the keeper", "swing and a miss — the keeper takes it", "past the outside edge into the gloves"]) } : { ang: Math.round(uAng), txt: `${pick(["plays it", "pushes it", "hits it"])} to ${p}, no run` }; }
  if (r === 0) { // dot: beaten, defended back, or hit straight at a fielder
    if (sh === "def") { const a = uAng != null ? uAng : (172 + rnd() * 16); return { ang: Math.round(a), txt: pick(["defended solidly", "blocked back to the bowler", "pushed back down the pitch"]) }; }
    const x = rnd(), ring = F.filter(f => f[1] < .75 && adiff(f[0], 0) > 30);
    if (!sh && (intent === "def" ? x < .6 : x < .25)) { const a = 172 + rnd() * 16; return { ang: Math.round(a), txt: pick(["defended solidly", "blocked back to the bowler", "pushed back down the pitch"]) }; }
    if (intent === "def" ? x < .75 : x < (sh ? .24 : .48)) { const lf = !sh && rnd() < .3; return { kp: lf ? 2 : 1, ang: 3, txt: lf ? pick(["left alone, the keeper collects", "shoulders arms — through to the keeper"]) : pick(["beaten! Through to the keeper", "swing and a miss — the keeper takes it", "past the outside edge into the gloves"]) }; }
    if (uAng != null) {
      const a = Math.round(((uAng + (rnd() - .5) * 3) + 360) % 360);
      const reg = sReg || Object.keys(REG).find(k => { const [lo, hi] = REG[k]; return a >= lo && a <= hi; }) || "straight";
      return { ang: a, txt: `${pick(reg === "leg" || reg === "fine" ? ["works it", "flicks it", "nudges it"] : reg === "point" || reg === "third" ? ["cuts it", "dabs it", "steers it"] : ["drives", "pushes it", "punches it"])} straight to ${posName(a, false)}, no run` };
    }
    const reg0 = sReg || null;
    const cand = reg0 ? ring.filter(f => { const d = (f[0] + 360) % 360, [lo, hi] = REG[reg0]; return d >= lo - 25 && d <= hi + 25; }) : [];
    const f = cand.length ? pick(cand) : ring.length ? pick(ring) : [180, .3], a = sReg && !cand.length ? (REG[sReg][0] + REG[sReg][1]) / 2 + (rnd() - .5) * 14 : (f[0] + (rnd() - .5) * 6 + 360) % 360;
    const reg = sReg || Object.keys(REG).find(k => { const [lo, hi] = REG[k]; return a >= lo && a <= hi; }) || "straight";
    return { ang: Math.round(a), txt: `${pick(reg === "leg" ? ["works it", "flicks it", "nudges it"] : reg === "point" || reg === "third" ? ["cuts it", "dabs it", "steers it"] : ["drives", "pushes it", "punches it"])} straight to ${posName(a, false)}, no run` };
  }
  const loft = r >= 6 || (r === 4 && rnd() < (intent === "hard" ? .5 : .2));
  if (uAng != null) {
    // Batter dragged the 360-degree Shot Wheel to uAng: send the ball in that exact direction!
    let a = Math.round(((uAng + (rnd() - .5) * 2) + 360) % 360);
    /* v551: runs along the ground never go straight through a fielder: the ball beats him a few degrees either side (up to 14), into the nearest real gap */
    if (r >= 1 && r <= 4 && !(r === 4 && loft)) {
      const needI = r === 1 ? 5 : 8, needD = r >= 4 ? 9 : 0;
      const ok = x => { const g = gaps(x, fld, inn.spots); return g.inner >= needI && g.deep >= needD; };
      if (!ok(a)) { for (let d = 2; d <= 14; d += 2) { const c1 = (a + d + 360) % 360, c2 = (a - d + 360) % 360; if (ok(c1)) { a = Math.round(c1); break; } if (ok(c2)) { a = Math.round(c2); break; } } }
    }
    const reg = sReg || Object.keys(REG).find(k => { const [lo, hi] = REG[k]; return a >= lo && a <= hi; }) || (a < 60 ? "third" : a < 105 ? "point" : a < 155 ? "cover" : a <= 205 ? "straight" : a < 295 ? "leg" : "fine");
    const v = verbFor(reg, eff, sp, loft, sh);
    return { ang: a, txt: r >= 6 ? `${v} — over ${posName(a, true)}!` : r === 4 ? `${v} — races away past ${posName(a, false)}` : `${v} — into the gap at ${posName(a, r >= 2)} for ${r === 1 ? "a single" : r + " runs"}` };
  }
  const reg = sReg || pickW(W), [lo0, hi0] = REG[reg];
  // Widen candidate arc slightly on boundaries so the ball always pierces a genuine open gap between placed fielders
  const pad = r >= 4 ? 18 : 6;
  const lo = (sh === "pull" ? 242 : sh === "flick" ? 210 : reg === "leg" && eff === "bounce" ? 238 : lo0) - pad;
  const hi = (sh === "flick" ? 248 : sh === "pull" ? 286 : hi0) + pad;
  let best = (lo + hi) / 2, bs = -1e9;
  for (let k = 0; k < 18; k++) {
    const a = ((lo + (k / 17) * (hi - lo) + (rnd() - .5) * 4) + 360) % 360;
    const g = gaps(a, fld, inn.spots);
    const sc = r >= 4 ? Math.min(g.deep, 45) * 1.6 + g.inner * .45 : r === 1 ? -Math.abs(g.inner - 15) : g.inner + Math.min(g.deep, 22);
    if (sc > bs) { bs = sc; best = a; }
  }
  const a = Math.round((best + 360) % 360), v = verbFor(reg, eff, sp, loft, sh);
  return { ang: a, txt: r >= 6 ? `${v} — over ${posName(a, true)}!` : r === 4 ? `${v} — races away past ${posName(a, false)}` : `${v} — into the gap at ${posName(a, r >= 2)} for ${r === 1 ? "a single" : r + " runs"}` };
}
function catchAt(inn, eff, sp, shot, uAng) { // the fielder who takes it, in the exact direction or region the batter was aiming for
  const F = spotsToF(inn.spots, inn.fld || "bal");
  if (uAng != null && isFinite(uAng)) {
    const sorted = F.slice().sort((p, q) => adiff(p[0], uAng) - adiff(q[0], uAng));
    const f = sorted[0] || F[0];
    const a = (f && adiff(f[0], uAng) <= 28) ? ((f[0] + 360) % 360) : ((uAng + 360) % 360);
    return { ang: Math.round(a), pos: posName(a, f ? f[1] > .75 : true), deep: f ? f[1] > .75 : true };
  }
  const reg = (shot && SHOT_REG[shot]) || pickW(REG_W[sp ? "spin" : eff] || REG_W.good), [lo, hi] = REG[reg];
  const inReg = F.filter(f => { const d = (f[0] + 360) % 360; return d >= lo - 18 && d <= hi + 18; }), f = inReg.length ? pick(inReg) : pick(F.filter(x => x[1] > .75).length ? F.filter(x => x[1] > .75) : F);
  const a = (f[0] + 360) % 360; return { ang: Math.round(a), pos: posName(a, f[1] > .75), deep: f[1] > .75 };
}
function gaps(ang, fld, spots) {
  const F = spotsToF(spots, fld); let inner = 999, deep = 999;
  for (const [a, r] of F) { const d = adiff(ang, a); if (r < .75) inner = Math.min(inner, d); else deep = Math.min(deep, d); }
  return { inner, deep };
}
function isBracketed(ang, fld, spots, wantDeep, maxSide) {
  const F = spotsToF(spots, fld), lim = maxSide || 26;
  let left = false, right = false;
  for (const [a, r] of F) {
    if ((wantDeep && r < .75) || (!wantDeep && r >= .75)) continue;
    let d = ((a - ang) % 360 + 540) % 360 - 180;
    if (d <= 0 && -d <= lim) left = true;
    if (d >= 0 && d <= lim) right = true;
  }
  return left && right;
}
function skReal(m, bat, bowl, dv, z, rx) { // skill mode: the same strengths, weaknesses, specialities and pitch, as a timing-window factor
  const sp = isSpin(bowl), slow = ["slow", "knuckle", "sbounce", "flight"].includes(dv.d), eff = z === "short" || z === "bouncer" ? "bounce" : rx > .6 ? "wide" : z === "york" ? "york" : slow ? (sp ? "flight" : "slow") : sp ? dv.d : "good";
  const f = famOfDel(eff, sp), [ts, tw] = traits(bat), S = special(bowl); let k = 1;
  if (ts !== "pow" && f[ts]) k *= 1.1; const w0 = tw.slice(0, -1); if (f[w0] && (w0 !== "pace" || TB(m, cur(m)) * .3 > cur(m).B)) k *= .86;
  if (S && (S.d === eff || S.d === dv.d)) k *= .9;
  const pt = m.pitch; if (pt === "flat") k *= 1.06; else if (pt === "red") k *= (sp ? .97 : 1.03); else if (pt === "slow") k *= .93; else if (pt === "green" && !sp) k *= .95; else if (pt === "dry" && sp) k *= .93;
  if (m.dew && m.cur % 2 === 1 && sp) k *= 1.08;
  const rl = roleMul(m, cur(m), bat); k *= rl[0] < 1 ? .86 : rl[0] > 1 ? 1.04 : 1;
  k *= 1 + ((liveDelta(m, bat)[0] - evoBatDelta(bat)) - (liveDelta(m, bowl)[1] - evoBowlDelta(bowl))) * .02; // form and fatigue
  return k;
}
function contact20(v) {
  const c=v&&v.cc20;
  if(!c||!["bat","edge","toe","shoulder","glove","pad","body","helmet","stumps","miss"].includes(c.kind))return null;
  if(!Number.isFinite(c.u)||c.u<.749||c.u>1.011||!Number.isFinite(c.angle)||c.angle<0||c.angle>360||!Number.isFinite(c.speed)||c.speed<0||c.speed>48)return null;
  return {kind:c.kind,u:c.u,angle:c.angle,speed:c.speed,line:c.line===true};
}
function strike20(c,aim,power,kph){
  const diff=(c.angle-aim+540)%360-180;
  const edge=c.kind==="edge"||c.kind==="glove";
  const limit=edge?85:c.kind==="bat"?26:44;
  const angle=(360+aim+clamp(diff*(edge?.82:.4),-limit,limit))%360;
  const transfer=({bat:1,edge:.51,shoulder:.68,toe:.55,glove:.28})[c.kind]||0;
  const speed=clamp(transfer*(.42*c.speed+.28*clamp(kph||120,60,165)/3.6+26*power),3,48);
  return {angle,speed};
}
function contactOutcome20(c,dv,arrival){
  if(!c)return null;
  if(c.kind==="stumps")return {o:Math.abs(arrival)<.3&&c.u>.98?"w":"d",how:"bowled"};
  if(c.kind==="miss")return {o:"d",how:null};
  if(["pad","body","helmet"].includes(c.kind)){
    const lbw=c.kind==="pad"&&c.line&&Math.abs(arrival)<.21&&dv.x>=-.11;
    return {o:lbw?"w":"d",how:lbw?"lbw":null};
  }
  return null;
}
function resolveSkill(m, now, h) {
  try { nbRec(m, cur(m)); } catch (e) { }
  const inn = cur(m), bat = inn.st, bowl = inn.bow, B = inn.bt[bat], W = inn.bw[bowl], dv = m.dv, z = lenZone(dv.y);
  const before34={B:inn.B,dots:inn.dots,R:inn.R};
  const ov = `${Math.floor(inn.B / 6)}.${inn.B % 6 + 1}`, pre = `${ov} ${last(bowl)} to ${last(bat)}`, dn = dv.y < .03 ? "full toss" : `${SK_NAME[dv.d]}, ${LZN[z]}`;
  const bs = effBatRating(m, inn, bat), ws = effBowlRating(m, inn, bowl), fld = inn.fld || "bal";
  (inn.dh[bowl] = inn.dh[bowl] || []).push(dv.d); if (inn.dh[bowl].length > 6) inn.dh[bowl].shift();
  let res, tl = "", apl = 0, ftOk = null; const fhS601 = !!inn.fh;
  if (dv.wd) {
    inn.R += 1; inn.ex += 1; W.r += 1; inn.ov.push("wd"); res = { r: 1, x: "wd" };
    const w5d = wideExtra(m, inn, W, dv.x, bowl, false); if (w5d === 5) { res.r = 5; res.wd5 = true; }
    say(m, `${pre}: Wide! ${dv.x > 0 ? "Way outside off" : "Down the leg side"}${w5d === 5 ? W5TXT : " — one extra."}`, "x");
  } else {
    const contact=h.cc20,forced20=contactOutcome20(contact,dv,arrivalLine14(dv));
    const arrival14=arrivalLine14(dv), onSt = Math.abs(arrival14) < .3 && z !== "bouncer";
    if (B.cf == null) B.cf = .3;
    const rvX = arrival14-dv.x, sh0_mv = h.mv || 0, rx0_ln = (dv.x + rvX - sh0_mv * 1.4) > .20 ? "off" : (dv.x + rvX - sh0_mv * 1.4) < -.20 ? "leg" : "st"; // judge the line where the ball ARRIVES (reverse swing tails it into the pads)
    const prof_sk = shotProf(bat);
    const ts0 = h.tshot || "";
    const tsP = ts0 ? pickRealShot(bat, bowl, dv.d, z, rx0_ln, dv.x + rvX, h.dir, h.loft ? "hard" : "neu", ts0)
                   : pickRealShot(bat, bowl, dv.d, z, rx0_ln, dv.x + rvX, h.dir === "off" || h.dir === "third" ? "off" : h.dir === "leg" || h.dir === "fine" ? "leg" : "any", h.loft ? "hard" : "neu", "");
    const ts = contact && Object.hasOwn(SHOT_REG,ts0) ? ts0 : lengthSanity(tsP, dv.y, dv.x + rvX - sh0_mv * 1.4, isSpin(bowl));
    h.tshot = ts;
    if (ts0 && SHOT_REG[ts]) {
      const r0 = SHOT_REG[ts];
      h.dir = r0 === "cover" || r0 === "point" ? "off" : r0 === "third" ? "third" : r0 === "fine" ? "fine" : r0 === "leg" ? "leg" : "straight";
    }
    const rightFoot = h.ft ? h.ft === footFor(z) || z === "good" && h.ft === "f" || (ts === "sweep" || ts === "heli" || ts === "scoop") && h.ft === "f" : null, pp = dv.pp == null ? .5 : dv.pp;
    let win = clamp(70 + (bs - 70), 50, 95) * (dv.d === "slow" || dv.d === "flight" || dv.d === "googly" ? .9 : 1) * (z === "york" ? (ts === "heli" || ts === "def" ? 1.0 : .8) : z === "ft" || z === "full" ? 1.2 : 1) * clamp(1 - (ws - 85) / 110, .82, 1.15); // the bowler's class: Bumrah is much harder to time than a part-timer
    if (z === "york" && !isSpin(bowl) && revSwing(m, inn, bowl)) win *= .8; // reverse swing at the toes: late movement, tiny window
    if (ts === "def") win *= 1.38; // blocking gives a wide defensive timing window
    else if (ts === "sweep" && isSpin(bowl) && dv.d !== "googly") win *= 1.10;
    const sh0 = h.mv || 0, rx0 = arrival14 - sh0 * 1.4, lk = z + (rx0 > .6 ? "w" : ""), seen = (inn.lz = inn.lz || {})[bowl] || [];
    let rep = 0; for (let k = seen.length - 1; k >= 0 && seen[k] === lk; k--) rep++; // same ball again and again: the batter is waiting for it
    (inn.lz[bowl] = seen.concat(lk)).length > 4 && inn.lz[bowl].shift();
    win *= Math.min(1.3, 1 + rep * .11) * (!isSpin(bowl) ? (z === "bouncer" ? .8 : z === "short" ? .9 : 1) : z === "good" ? .88 : 1) /* spin on a good length: drift, dip and turn */ * (rx0 > .6 ? .86 : 1); // a quick bouncer or a ball wide of off is hard to middle
    win *= skReal(m, bat, bowl, dv, z, rx0);
    win *= (.8 + .4 * B.cf) * (rightFoot === true ? (h.sw ? 1.12 : 1.25) : rightFoot === false ? .75 : 1) /* swipe picks the foot for you */ * (isSpin(bowl) ? 1.05 - pp * .12 : 1.1 - pp * .2);
    const arc = !!h.sw; if (arc) win *= ({ easy: 1.12, hard: .7, legend: .64 }[m.lvl] || .8); /* v598: was 1.3 / 1.1 / .92 (and legend as easy as normal): nearly every swipe was 'perfect' */ // computer skill: how tight your timing must be against its bowling // arcade swipe batting: friendlier timing window
    if (dv.d === "knuckle" && h.loft) win *= .75; if (dv.d === "carrom") win *= .85; if (dv.d === "sbounce" && h.loft) win *= .8;
    const a = Math.abs(h.e), q = h.leave ? -1 : forced20 || h.miss19 ? 0 : contact && ["edge","glove"].includes(contact.kind) ? .2 : contact && a>4*win ? .2 : a <= win ? 1 : a <= win * 2 ? .75 : a <= win * 3 ? .45 : a <= win * 4 ? .2 : 0;
    tl = h.leave ? "Left alone" : h.miss19 ? "Beaten outside the blade" : q === 1 ? "Perfect timing" : q === .75 ? "Good timing" : q === .45 ? (h.e < 0 ? "Bit early" : "Bit late") : q === .2 ? "Edged" : (h.e < 0 ? "Way too early" : "Way too late");
    const sh = h.mv || 0, nat = naturalDir(dv, sh);
    let suit = h.dir === nat ? 1 : (h.dir === "straight" || nat === "straight") ? .85 : .65;
    if (h.dir === "third") suit = arrival14 > .35 && (z === "short" || z === "good" || z === "bouncer") ? .96 : .62;
    if (h.dir === "fine") suit = (arrival14 < .15 || ts === "scoop") ? .98 : .68;
    if (ts === "heli" && (z === "york" || z === "full" || z === "ft")) suit = 1.08;
    else if (ts === "pull" && (z === "short" || z === "bouncer")) suit = 1.08;
    else if (ts === "cut" && (rx0 > .22 || z === "short" || z === "bouncer")) suit = 1.08;
    else if (ts === "sweep" && isSpin(bowl)) suit = dv.d === "googly" ? .78 : 1.08;
    else if ((ts === "drive" || ts === "sdrive") && (z === "full" || z === "good" || z === "ft")) suit = Math.max(suit, 1.04);
    else if (ts === "flick" && arrival14 <= .18) suit = Math.max(suit, 1.05);
    if (h.loft && z === "york" && ts !== "heli" && ts !== "scoop") suit *= .6;
    suit *= FITSUIT[shotLevel(ts0 || ts, dv.d, z, rx0 > .22 ? "off" : rx0 < -.22 ? "leg" : "st", isSpin(bowl), prof_sk)] || 1;
    if (z === "ft") suit = Math.min(1.15, suit * 1.2);
    if (arc) suit = Math.max(suit, .74); // arcade: any direction is playable, but going with the line pays best
    const rx = arrival14 - sh * 1.4; if (Math.abs(rx) > .7 && h.dir === (rx > 0 ? "off" : "leg")) suit *= 1.1; // width to free the arms
    const pw = ts === "def" ? .22 : (h.pw == null ? (h.loft ? 1 : .65) : h.pw);
    const p = q <= 0 ? 0 : q * suit * (.92 + (bs - 70) / 120) * (rightFoot === true ? 1.05 : rightFoot === false ? .9 : 1) * (.96 + rnd() * .08); // timing and shot choice decide it, very little luck
    let o = "d", how = null, ang = null;
    const angFor = d => h.wang != null ? (180 - (h.wang + clamp(h.e * .3, -45, 45)) + 360) % 360 : ts === "sweep" ? 235 + rnd() * 35 : ts === "scoop" ? 320 + rnd() * 26 : /* early = drags it to leg, late = steers it to off */ d === "off" ? 95 + rnd() * 70 : d === "leg" ? 195 + rnd() * 70 : d === "third" ? 20 + rnd() * 30 : d === "fine" ? 310 + rnd() * 30 : 165 + rnd() * 30;
    const att = fld === "att" ? 1 : 0, def = fld === "def" || fld === "death" ? 1 : 0, risky = z === "bouncer" ? (isSpin(bowl) ? .05 : (ts === "pull" || ts === "cut" ? .08 : .18)) /* hooking is a gamble */ : z === "york" ? (ts === "heli" || ts === "def" ? .04 : .1) : rx0 > .7 ? .08 /* reaching for it */ : 0;
    const aim20=angFor(h.dir), response20=contact&&!forced20?strike20(contact,aim20,pw,dv.kph):null;
    const sa = response20?response20.angle:aim20, gp = gaps(sa, fld, inn.spots), stopW = 9 + (1 - pw) * 6;
    const revY = z === "york" && !isSpin(bowl) && revSwing(m, inn, bowl); /* a reversing yorker tails late into the toes: almost impossible to get under */
    const lfBase = ((ts === "heli" && z === "full") ? 1.04 : (ts === "heli" && z === "york") ? .84 : ts === "scoop" ? (z === "york" ? .8 : .98) : (arc ? (z === "york" ? .7 : z === "bouncer" ? .82 : z === "short" ? .88 : z === "good" ? .9 : 1) : { ft: 1.05, full: 1, short: .84, good: .8, bouncer: .74, york: .55 }[z] || .85)) * (revY ? .82 : 1);
    const lf = lfBase * (rx0 > .7 && h.dir !== "off" ? .85 : 1), pl = Math.min(1.04, p) * lf; // lofting a good length or yorker is hard // hit the gaps: the field decides where runs come
    if (h.leave) { if (onSt && rnd() < .55) { o = "w"; how = z === "york" || z === "full" ? "bowled" : "lbw"; } }
    else if(forced20){
      o=forced20.o;how=forced20.how;
      tl=({stumps:"Through the gate",body:"Off the body",helmet:"Hit the helmet",pad:"Off the pad",miss:"Play and miss"})[contact.kind];
    }
    else if (q === 0) {
      if (isSpin(bowl) && (h.loft || dv.d === "flight") && z !== "bouncer" && rnd() < .26) { o = "w"; how = "stumped"; }
      else if (onSt && rnd() < (.55 + Math.abs(sh) * .2) * (ts === "def" ? .35 : 1)) { o = "w"; how = z === "york" || z === "full" || z === "ft" ? "bowled" : "lbw"; }
    }
    else if (q === .2) { if (rnd() < (.28 + att * .1) * (ts === "def" ? .35 : 1)) { o = "w"; how = rnd() < .65 ? "cb" : "caught"; } else { o = rnd() < .4 ? "1" : "d"; ang = rnd() < .5 ? 25 + rnd() * 25 : 315 + rnd() * 25; } }
    else if (h.loft) {
      const near = Math.min(gp.inner, gp.deep);
      const x = rnd();
      if (arc && q === 1 && pw >= .85 && pl >= .86) { if (x < .05 + (gp.deep < 10 ? .25 : 0) + def * .08) { o = "w"; how = "caught"; } else o = x < .38 ? "6" : x < .62 ? "4" : x < .82 ? "2" : "1"; } // v598: middled it: out of the park, unless a deep fielder is waiting
      else if (pl >= .92 && pw >= .95) { if (gp.deep < 8 && x < .25 + def * .1) { o = "w"; how = "caught"; } else o = arc ? (x < .38 ? "6" : x < .66 ? "4" : "2") : x < .6 ? "6" : "4"; }
      else if (pl >= .78) { if ((gp.deep < 11 || near < 8) && x < (arc ? .27 : .35) + risky + def * .1) { o = "w"; how = "caught"; } else o = arc ? (x < .5 ? "4" : x < .6 ? "6" : x < .85 ? "2" : "1") : x < .55 ? "4" : x < .75 ? "6" : "2"; }
      else if (pl >= .55) { if (near < 14 && x < .5 + risky) { o = "w"; how = "caught"; } else o = pl > .68 ? "2" : "1"; }
      else if (near < 18 && rnd() < .5 + risky) { o = "w"; how = "caught"; } else o = near < 18 ? "d" : "1";
      ang = sa;
    } else if (suit < .8 && (z === "good" || z === "york") && rnd() < .1) { o = "w"; how = rnd() < .6 ? "cb" : "lbw"; ang = sa; } // playing across the line
    else if (pw < .35) { o = gp.inner < stopW ? "d" : p >= .45 ? "1" : "d"; ang = sa; } // soft push / block
    else {
      const deepCut = gp.deep < 11 || isBracketed(sa, fld, inn.spots, true, 26);
      if (arc && q === 1 && pw >= .5) o = gp.inner < stopW && rnd() < (pw >= .75 ? .45 : .75) ? (rnd() < .5 ? "1" : "d") : /* a firm, middled drive beats the inner ring more often than not */ deepCut ? (rnd() < .6 ? "2" : "1") : rnd() < (suit >= .95 ? .46 : .22) ? "4" : rnd() < .6 ? "2" : "1"; // perfect timing: it races away if you found the gap with the line
      else if (arc && q === .75 && pw >= .6) o = gp.inner < stopW ? (rnd() < .08 ? (how = "caught", "w") : rnd() < .5 ? "1" : "d") : deepCut ? "1" : rnd() < (suit >= .95 ? .3 : .15) ? "4" : rnd() < .5 ? "2" : "1";
      else if (gp.inner < stopW) { o = p >= .8 ? "1" : "d"; if (q <= .75 && rnd() < (q <= .45 ? .18 : .06)) { o = "w"; how = "caught"; } } // straight to a fielder
      else if (p >= .92 && pw >= .6) o = deepCut ? (p > .98 ? "2" : "1") : "4";
      else if (p >= .82 && pw >= .6) o = deepCut ? "1" : "2";
      else if (p >= .6) o = deepCut ? "1" : pw >= .6 ? "2" : "1";
      else if (p >= .35) o = "1";
      else o = "d";
      // v474: Realistic skill-mode run-outs on tight 1s/2s driven by fielding team's arm & agility
      if ((o === "1" || o === "2") && gp.inner < stopW + 8) {
        const fa = fieldSubAvg(inn);
        const roP = clamp(((fa.arm + fa.agi) * 0.5 - 68) * 0.0008 + (o === "2" ? 0.008 : 0.004), 0.002, 0.024);
        if (rnd() < roP) { m._roComp = o === "2" ? 1 : 0; o = "w"; how = "runout"; }
      } else if (o === "d" && rnd() < .002) { o = "w"; how = "runout"; }
      ang = sa;
    }
    if(response20 && !h.leave){
      ang=sa;
      if(how==="lbw"){how=null;o="d"}
      if(contact.kind==="toe"||contact.kind==="shoulder"){
        tl=contact.kind==="toe"?"Off the toe":"High on the blade";
        if(+o>2)o=response20.speed>=20?"2":"1";
      }
      if(contact.kind==="glove")tl="Gloved";
      if(o==="6" && response20.speed<29)o="4";
      if(o==="4" && response20.speed<19)o="1";
    }
    const nearMiss = !forced20 && o !== "w" && (((q === 0 || h.leave) && onSt) || q === .2) && rnd() < .6;
    apl = (o === "w" && (how === "lbw" || how === "cb")) || nearMiss ? 1 : 0; ftOk = rightFoot;
    if (!h.leave) B.cf = clamp((B.cf == null ? .3 : B.cf) + .06 + (o === "4" || o === "6" ? .1 : 0) - (q === 0 || q === .2 ? .25 : 0), 0, 1); // a set batter sees it better
    if (dv.nb && o === "w" && how !== "runout") o = "d";
    const fhS = !!inn.fh; inn.fh = !!dv.nb; if (fhS && o === "w" && how !== "runout") o = "d"; // free hit after a no-ball
    if (o === "w" && how === "caught") m._ct579 = pickCatcher(inn, bowl);
    if (o === "w" && how === "caught" && rnd() < catchDropP(inn, m._ct579)) { o = "1"; how = null; m._ct579 = null; say(m, `${pre}: DROPPED! ${pick(["A sitter goes down", "Put down in the deep", "Through the fingers"])} — ${last(bat)} survives.`, "x"); }
    if (o === "w" && (how === "cb" || how === "stumped")) { const KQ = keeperQ(inn), kq = KQ.kq; const miss = KQ.noWK ? (how === "stumped" ? .45 : .33) : clamp(.085 - (kq - 76) * .0042, .008, .15); if (rnd() < miss) { o = how === "stumped" ? "d" : "1"; how = null; say(m, `${pre}: ${o === "d" ? "Missed stumping!" : "DROPPED behind the stumps!"} — ${last(bat)} survives.`, "x"); } }
    learn(m, bat, bowl, famOf(dv), o === "w" || o === "d" ? 0 : +o, o === "w", ang); wpRec(m, inn);
    if (dv.nb) { inn.R += 1; inn.ex += 1; W.r += 1; }
    else { inn.B++; W.b++; B.b++; }
    if (o === "w") {
      const fl = inn.bx.filter(i => i !== bowl), wk = inn.bx.find(i => P[i][1] === "WK") || pick(fl.length ? fl : [bowl]), outFl = fl.filter(i => i !== wk), f = m._ct579 != null && fl.includes(m._ct579) ? m._ct579 : pick(outFl.length ? outFl : fl.length ? fl : [bowl]); m._ct579 = null;
      const ht = how === "bowled" ? `b ${last(bowl)}` : how === "lbw" ? `lbw b ${last(bowl)}` : how === "stumped" ? `st ${last(wk)} b ${last(bowl)}` : how === "cb" ? `c ${last(wk)} b ${last(bowl)}` : how === "runout" ? `run out (${last(f)})` : f === bowl ? `c & b ${last(bowl)}` : `c ${last(f)} b ${last(bowl)}`;
      if (how !== "runout") { W.w++; if (m.h2h) { const hk = bowl + ":" + bat; m.h2h[hk] = (m.h2h[hk] || 0) + 1; } }
      inn.W++; B.out = ht; inn.ov.push("W"); inn.fow.push(`${inn.R}-${inn.W} (${last(bat)}, ${Math.floor(inn.B / 6)}.${inn.B % 6})`);
      const story = { bowled: "through the gate, stumps rattled!", lbw: "trapped plumb in front!", stumped: "beaten in the flight, stumped in a flash!", cb: "nicked and taken behind!", caught: h.loft ? "skied it, taken in the deep!" : "chipped straight to the fielder!", runout: "mix-up, run out!" }[how];
      say(m, `${pre}: OUT! ${dn} — ${tl.toLowerCase()}, ${story} ${nm(bat)} ${ht} ${B.r} (${B.b})`, "w");
      const roCompSk = (how === "runout" && m._roComp) ? 1 : 0; m._roComp = 0;
      if (roCompSk) { inn.R += 1; B.r += 1; W.r += 1; }
      if(dv.nb || roCompSk){
        inn.ov[inn.ov.length-1]=(dv.nb?"nb+":"")+(roCompSk?"1+":"")+"W";
        inn.fow[inn.fow.length-1]=inn.R+"-"+inn.W+" ("+last(bat)+", "+Math.floor(inn.B/6)+"."+inn.B%6+")";
      }
      res = { r: roCompSk + (dv.nb?1:0), ...(dv.nb?{x:"nb"}:{}), w: 1, how: ht, hk: how, ang: (how === "caught" || how === "runout") ? Math.round(ang == null ? sa : ang) : undefined }; inn.st = null; inn.wp = true;
    } else {
      const r = o === "d" ? 0 : Number(o);
      inn.R += r; B.r += r; W.r += r; if (r === 4) B.f++; if (r === 6) B.s++;
      inn.ov.push(dv.nb ? (r > 0 ? "nb+" + r : "nb") : r === 0 ? "•" : String(r));
      const sh = { off: h.loft ? "lofts it over extra cover" : "drives through the off side", straight: h.loft ? "launches it straight back over the bowler" : "punches it down the ground", leg: h.loft ? "smokes it over midwicket" : "whips it through the leg side", third: "runs it down to third man", fine: "glances it fine" }[h.dir];
      const t = h.leave ? `${dn}, left alone.` : r === 6 ? `SIX! ${tl}, ${last(bat)} ${sh}!` : r === 4 ? `FOUR! ${tl}, ${last(bat)} ${sh}.` : r ? `${dn} — ${last(bat)} ${sh} for ${r === 1 ? "a single" : r + " runs"}.` : `${dn} — ${tl.toLowerCase()}, no run.`;
      say(m, `${pre}: ${dv.nb ? "NO-BALL (third bouncer)! " : ""}${t}`, r >= 4 ? "b" : dv.nb ? "x" : "");
      res = { r: r + (dv.nb ? 1 : 0), ang: ang == null ? (r === 0 ? 3 : 180) : Math.round(ang) }; if (dv.nb) res.x = "nb";
      if (r === 0 && (h.leave || q === 0)) { res.kp = h.leave ? 2 : 1; res.ang = 3; } // left alone or missed: the keeper takes it
      if (r % 2 === 1 && inn.ns != null) [inn.st, inn.ns] = [inn.ns, inn.st];
    }
  }
  if(h.cc20 && !dv.wd){
    res.cc20=h.cc20.kind;
    res.contactU20=h.cc20.u;
    if(!contactOutcome20(h.cc20,dv,arrivalLine14(dv))&&!h.miss19){
      res.exit20=+strike20(h.cc20,res.ang??180,clamp(h.pw??.65,0,1),dv.kph).speed.toFixed(2);
    }
  }
  if(AlphaCr&&(res.x||dv.nb||dv.wd))AlphaCr.learn34?.(_acApi,m,inn,null,dv.d,{x:true},false,false);
  if(AlphaCr&&!res.x&&!dv.nb&&!dv.wd&&!m.nets){
    const view34={...inn,...before34,st:bat,bow:bowl};
    const del34=(AlphaCr.delivery34?AlphaCr.delivery34(dv.d,dv.y,dv.x):dv.d);
    const it34=h.leave||h.tshot==="def"?"def":h.loft?"hard":(h.pw??.5)>.64?"agg":"neu";
    AlphaCr.recordBall(_acApi,m,view34,it34,del34);
    AlphaCr.learn34?.(_acApi,m,view34,it34,del34,res,h.manual34,manualBowl34.delete(dv));
    if(!res.x)inn.seq5=AlphaCr.append5?.(inn,del34,it34,res.r,res.w);
  }
  if (!dv.nb && !dv.wd && !fhS601) { /* v601: the umpire can be wrong in Skill Mode too, and you can ask for a review */
    const ch0 = m.ch; try { m.ch = { ...(ch0 || {}), ax: dv.x, ay: dv.y }; m._pendRes = res; umpire(m, inn, res, bat, bowl, now); } catch (e) { /* never block a ball */ } m._pendRes = null; m.ch = ch0;
  }
  if (!res.x) inn.dots = res.w || res.r ? 0 : (inn.dots || 0) + 1;
  { /* milestones and hat-trick drama in Skill Mode (shown as a banner; the batter celebrates in 3D) */
    const bB = inn.bt[bat];
    if ((!res.x && !res.w && bB && res.r > 0 && bB.r - res.r < 50 && bB.r >= 50) || (!res.x && !res.w && bB && res.r > 0 && bB.r - res.r < 100 && bB.r >= 100)) {
      res.ms = bB.r >= 100 ? 100 : 50; res.msn = last(bat); res.msr = bB.r;
      say(m, res.ms === 100 ? `💯 HUNDRED! ${nm(bat)} raises the bat — ${bB.r} off ${bB.b}!` : `🏏 FIFTY! ${nm(bat)} raises the bat — ${bB.r} off ${bB.b}.`, "b");
    }
    if (!res.x) {
      if (res.w && res.hk !== "runout") { inn.hw = inn.hwb === inn.bow ? (inn.hw || 0) + 1 : 1; inn.hwb = inn.bow; } else inn.hw = 0;
      if (inn.hw === 2) { res.htb = last(inn.bow); say(m, `🔥 HAT-TRICK BALL! ${nm(inn.bow)} is on two in two.`, "info"); }
      else if (inn.hw >= 3) { res.hat = last(inn.bow); say(m, `🎩 HAT-TRICK! ${nm(inn.bow)} takes three in three!`, "w"); }
    }
  }
  const dirN = { off: "off side", straight: "straight", leg: "leg side", third: "late cut", fine: "glance" };
  const TSHOT_NAME = { midwicket:"Midwicket Slog",inside_out:"Inside-out Drive", off_drive: h.loft ? "Lofted Off Drive" : "Off Drive", on_drive: h.loft ? "Lofted On Drive" : "On Drive", leg_glance: "Leg Glance", drive: h.loft ? "Lofted Cover Drive" : "Cover Drive", cut: h.loft ? "Upper Cut" : "Square Cut", late_cut: "Late Cut", upper_cut: "Upper Cut", punch: "Back-Foot Punch", sdrive: h.loft ? "Lofted Straight Drive" : "Straight Drive", loft: "Lofted Drive", charge: "Down the Track Loft", flick: h.loft ? "Lofted Leg Flick" : "Leg Flick", pull: z === "bouncer" && h.loft ? "Hook Shot" : "Pull Shot", hook: "Hook Shot", sweep: h.loft ? "Slog Sweep" : "Sweep", slog_sweep: "Slog Sweep", rsweep: "Reverse Sweep", scoop: "Dilscoop / Ramp", ramp: "Dilscoop / Ramp", heli: "Helicopter Shot", def: "Solid Block" };
  const shotLabel = h.leave ? "Leave" : (h.tshot && TSHOT_NAME[h.tshot] ? TSHOT_NAME[h.tshot] : `${h.loft ? "Lofted" : "Along the ground"} · ${dirN[h.dir]}`);
  if (res.r >= 4 && !res.x && !h.leave && inn.bd !== null) { const ang = h.wang != null ? (180 - (h.wang + clamp(h.e * .3, -45, 45)) + 360) % 360 : ({ off: 130, leg: 230, third: 35, fine: 325 }[h.dir] || 180); (inn.bd = inn.bd || []).push([inn.B, ang]); } // remembered so the AI captain can see where the boundaries go
  if (apl && !res.ump) { res.ap = 1; res.drs = res.w ? (res.hk === "lbw" || res.hk === "cb" ? res.hk : undefined) : (Math.abs(dv.x) < 0.25 ? "lbw" : "cb"); }
  if (ftOk != null) res.fo = ftOk ? 1 : 0;
  try { mindBall(m, inn, bat, bowl, res, dv.y, dv.x, res.ang); res.md = [moodFace(m, inn, bat, true), moodFace(m, inn, bowl, false)]; } catch (e) { }
  try { offerRun(m, inn, res, bat, bowl); } catch (e) { m.rnq = null; }
  m.last = { ...res, tm: m.ch && m.ch.tm, cf: condF(m, inn), kph: dv.kph, ax: dv.x, ay: dv.y, ln: dv.x > 0.12 ? "off" : dv.x < -0.12 ? "leg" : "st", vtype: dv.vtype || dv.d, sw: dv.sw > 0 ? "out" : dv.sw < 0 ? "in" : "seam", sp: m.sp || 1, ft: h.ft || null, tshot: h.tshot || "", bat, ns: inn.ns, bowl, int: null, del: dv.d, full: dv.y < .03, fld: inn.fld, ab: !!h.auto, n: m.n, sk: 1, tl, shot: shotLabel, dz: LZN[z], dv: { x: dv.x, y: dv.y, tx: dv.tx, ty: dv.ty, ft: !!dv.ft }, ov: `${Math.floor(inn.B / 6)}.${inn.B % 6}` };
  ask(m, "pause", now, res.rvq && !m.fast ? 18500 : (res.ap ? 900 : 0) + (res.rvr ? (m.introW ? 9500 : 2600) : 0) + (!m.fast && m.introW && res.w ? 3500 + (res.hk === "runout" ? 10500 : 0) : 0) + (m.fast ? (res.w ? 1700 : res.r >= 4 ? 1300 : 800) : (res.w ? 9200 : res.r >= 6 ? 8200 : res.r >= 4 ? 7800 : res.r === 3 ? 9800 : res.r === 2 ? 8300 : res.r ? 6900 : 5000))); // time to watch the ball, the runs and the reactions before the next one
}
function inningsOver(m) {
  const inn = cur(m), all = Math.max(1, inn.xi.length - 1);
  if (m.fc) return inn.W >= all || !!inn.dec || fcLeft(m) <= 0 || (m.cur === 3 && inn.R >= m.tgt);
  return inn.W >= all || inn.B >= TB(m, inn) || (chase(m) && inn.R >= m.tgt);
}
/* a ball aimed outside the wide guidelines (beyond the tramlines, adjusted for batter stance) is called Wide */
const wideLines = m => { /* v342: calibrated off-side wide tramline (0.49m) so 0.53-0.59m balls are realistically called wide */
  const stc = !m.ch ? 0 : (Number(m.ch.stance) || 0), off = 0.774 + Math.max(0, stc) * 0.18, leg = -0.29 + Math.min(0, stc) * 0.16;
  return { off, leg, offOut: off + 0.08, legOut: leg - 0.06 }; /* v549: ICC wide guide line 0.89 m from middle stump */
};
/* v549: a wide that beats the keeper runs away for five wides (rare: more often down leg, from pace) */
const wideExtra = (m, inn, W, axv, bowl, left) => {
  if (m.tac) return 1; // v616: the app drew the ball that ran to the rope as if the batter had hit it for four
  const offS = axv == null || !isFinite(axv) ? true : axv > 0;
  const p = clamp((offS ? 0.012 : 0.035) + (isSpin(bowl) ? -0.008 : 0.006) - (left ? 0.01 : 0), 0.003, 0.05);
  if (rnd() >= p) return 1;
  inn.R += 4; inn.ex += 4; W.r += 4; for (let k = 0; k < 4; k++) inn.ov.push("wd");
  return 5;
};
const W5TXT = " Beats the keeper and races away — FIVE wides!";
const wideAim = (m, del) => {
  if (!m.tac || !m.ch || m.ch.ax == null) return false;
  const L = wideLines(m), inn = m.inn && m.inn[m.cur];
  const sh = (inn && inn.bow != null) ? arrShift(m, inn.bow, m.ch.ay, inn.st) * 0.65 : 0;
  const finAx = m.ch.ax + sh;
  return m.ch.ax > L.offOut || m.ch.ax < L.legOut || finAx > L.offOut + 0.03 || finAx < L.legOut - 0.03;
};
/* an AI captain reacts mid-over: two boundaries into the same area in the last ten balls and he moves a fielder out there (once an over) */
/* one short reactive line for the ball commentary: placement, mistiming, a captain's move paying off, pressure */
function reactLine(m, inn, bat, r, ang, isW) {
  const human = !!(m.tac && m.ch && m.ch.wAim != null && !m.ch.autoBat && !m.ch.aiAim), ae = human && m.ch.wErr != null ? m.ch.wErr : null;
  const adf = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const fm = inn.fmv && inn.B - inn.fmv.B <= 8 && !inn.fmv.said ? inn.fmv : null;
  if (fm && ang != null && SLOT_MAP[fm.to] && adf(SLOT_MAP[fm.to][0], ang) < 20 && ((r === 0 && SLOT_MAP[fm.to][1] <= .6) || (r === 1 && SLOT_MAP[fm.to][1] > .6))) { fm.said = 1; return pick([`Straight to the fielder the captain just moved to ${fm.to} — smart captaincy.`, `The new ${fm.to} cuts that off. The captain read it.`]); }
  if (r >= 4 && (inn.dots || 0) >= 3) return pick([`Breaks the shackles after ${inn.dots} dots!`, `That releases the pressure after ${inn.dots} dot balls.`]);
  if (ae != null && r >= 4 && Math.abs(ae) <= 2) return pick(["Picked the gap to perfection.", "Exactly where he aimed it — placement, not power.", "Threaded the needle between the fielders."]);
  if (ae != null && r <= 1 && Math.abs(ae) >= 6) return pick([`Not out of the middle — ${Math.abs(ae)}° off where he wanted it.`, "Mistimed — it didn't go where he aimed.", "Slightly off the bat face, the angle went wrong."]);
  if (r === 0 && (inn.dots || 0) >= 3) return pick([`Pressure building — ${inn.dots + 1} dots in a row.`, `Another dot. ${inn.dots + 1} on the bounce now.`]);
  const B = inn.bt[bat]; if (r >= 1 && B && B.b === 0 && r >= 4) return "What a way to get off the mark!";
  return "";
}
function aiShiftField(m, online) {
  const inn = cur(m); if ((!m.tac && !m.sk) || !inn || m.ph !== "inn" || inn.bow == null || !inn.spots || online(inn.bowl)) return;
  const isBenchDefault = !!(m.bth && m.bth[inn.bowl] && m.bth[inn.bowl].v3 === 0 && !m.aiT);
  if (isBenchDefault) return;
  const ph = phaseOf(m, inn), ov = Math.floor(inn.B / 6);

  // 1. If the striker changed mid-over (e.g. a tailender walked in or rotated onto strike), adjust field template immediately!
  if (inn.st != null && inn._lastFldSt !== inn.st) {
    const prevSt = inn._lastFldSt;
    inn._lastFldSt = inn.st;
    const prevTail = prevSt != null && batSkill(prevSt) < 58;
    const nowTail = batSkill(inn.st) < 58;
    if (prevSt != null && prevTail !== nowTail) {
      const wantFld = aiField(m, inn);
      if (wantFld !== inn.fld && fieldsAllowed(m, inn).includes(wantFld)) {
        inn.fld = wantFld;
        aiTweakField(m, inn);
        inn.fld = fldOfSpots(inn.spots);
        say(m, `🧢 ${inn.bowl} captain adjusts the field for ${last(inn.st)}: ${FNAME[inn.fld]}.`, "info");
        return;
      }
    }
  }

  // 2. React to boundaries hit in the current/recent overs by moving a fielder into the gap!
  const bd = (inn.bd || []).filter(x => inn.B - x[0] <= 18); inn.bd = bd;
  inn.shCnt = (inn.shOv === ov) ? (inn.shCnt || 0) : 0;
  inn.shOv = ov;
  const adf = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  if (inn.shCnt >= 2) return;
  if (brainOn620(m, inn) && m.need === "ball" && !(m.ch && m.ch.bowl)) { try { if (brainShift620(m, inn, ph)) return; } catch (e) { if (!aiShiftField.e) { aiShiftField.e = 1; console.error("field shift", e && e.stack); } } if ((inn.aimH || []).length) return; }
  if(inn.B%6&&inn.shCnt===0&&_alphaCrWeightFor(m,inn.bowl)){
    const trap=AlphaCr?.trap36?.(_acApi,m,inn);
    if(trap?.zone&&!_acApi.cover36(inn,trap.zone)&&aiTweakField(m,inn,true)){
      inn.fld=fldOfSpots(inn.spots);inn.shCnt++;return;
    }
  }  if (bd.length < 1) return aiReadBatter(m, inn, ph, adf);
  const needSpread = (inn.fld === "att" && (bd.length >= 2 || overRuns(inn) >= 14)) || (inn.fld === "bal" && (bd.length >= 2 || overRuns(inn) >= 14));
  if (inn.shCnt >= 1 && !needSpread) return; // one gap-plug an over: the field must not jump around every ball
  if (needSpread) {
    const targets = inn.fld === "att" ? ["bal", "def", "death"] : ["def", "death"];
    for (const f of targets) {
      if (!fieldsAllowed(m, inn).includes(f)) continue;
      const sp = presetSpots(f, ph);
      if (!spotsLegal(sp, ph)) {
        inn.spots = sp; inn.fld = fldOfSpots(sp); aiTweakField(m, inn); inn.shCnt++;
        say(m, `🧢 ${inn.bowl} captain spreads the field to ${FNAME[inn.fld]} after those boundaries.`, "info");
        return;
      }
    }
  }
  const lastB = bd[bd.length - 1];
  if (!lastB || inn.B - lastB[0] > 2) return aiReadBatter(m, inn, ph, adf);
  const c = lastB[1];
  const deepIn = inn.spots.filter(n => SLOT_MAP[n] && SLOT_MAP[n][1] > .6).some(n => adf(SLOT_MAP[n][0], c) < 26);
  if (deepIn) return;
  const wantDeep = ph > 0 || inn.spots.filter(n => SLOT_MAP[n] && SLOT_MAP[n][1] > .6).length >= 2;
  const cand = Object.keys(SLOT_MAP).filter(n => (wantDeep ? SLOT_MAP[n][1] > .6 : SLOT_MAP[n][1] <= .6) && !inn.spots.includes(n)).sort((x, y) => adf(SLOT_MAP[x][0], c) - adf(SLOT_MAP[y][0], c));
  const tgt = cand[0]; if (!tgt || adf(SLOT_MAP[tgt][0], c) > 45) return;
  const basePen = fieldSpreadPen(inn.spots);
  const out = inn.spots.filter(n => SLOT_MAP[n] && (SLOT_MAP[n][1] > .6) === (SLOT_MAP[tgt][1] > .6))
    .sort((x, y) => fieldSpreadPen(inn.spots.map(n => n === x ? tgt : n)) - fieldSpreadPen(inn.spots.map(n => n === y ? tgt : n)) || adf(SLOT_MAP[y][0], c) - adf(SLOT_MAP[x][0], c));
  for (const o of out) {
    if (o === "Slip" && ph === 0) continue;
    const sp = inn.spots.map(n => n === o ? tgt : n);
    if (!spotsLegal(sp, ph) && fieldSpreadPen(sp) <= basePen + 0.14) { /* v521: never open a giant gap elsewhere */
      inn.spots = sp; inn.fld = fldOfSpots(sp); inn.shCnt++; inn.fmv = { to: tgt, from: o, B: inn.B, why: "gap" };
      say(m, `🧢 ${inn.bowl} captain plugs the gap — ${tgt} moves across from ${o}.`, "info");
      return;
    }
  }
}
/* the AI captain reads the batter: where he keeps scoring (singles too, not only boundaries) and where a human keeps aiming */
function aiReadBatter(m, inn, ph, adf) {
  if (inn.st == null || (inn.shCnt || 0) >= 2) return; // allow up to 2 smart field reads per over when a user spams a sector
  const recent = (inn.zm || []).filter(x => inn.B - x[0] <= 12);
  const aims = (inn.aimH || []).filter(x => x[3] === inn.st && inn.B - x[0] <= 8).slice(-3);
  let c = null, deep = false, why = "";
  if (aims.length >= 2) {
    const subAims = aims.slice(-2);
    const base = subAims[subAims.length - 1][1], spread = Math.max(...subAims.map(a => adf(a[1], base)));
    if (spread <= 34 && (aims.length >= 3 || subAims.some(a => a[2] === "hard"))) {
      let sx = 0, sy = 0; subAims.forEach(a => { sx += Math.sin(a[1] * Math.PI / 180); sy += Math.cos(a[1] * Math.PI / 180); });
      c = ((Math.atan2(sx, sy) * 180 / Math.PI) + 360) % 360;
      deep = subAims.filter(a => a[2] === "hard").length >= 1 || ph > 0;
      why = "habit";
    }
  }
  if (c == null && recent.length >= 3) {
    let best = null;
    for (let a = 0; a < 360; a += 15) { let runs = 0, bnd = 0; recent.forEach(z => { if (adf(z[1], a) <= 30) { runs += z[2]; if (z[2] >= 4) bnd++; } }); if (!best || runs > best.runs) best = { a, runs, bnd }; }
    if (best && best.runs >= 7) { c = best.a; deep = best.bnd >= 1; why = "zone"; }
  }
  if (c == null) return; if (c > 335 || c < 5) c = 335; else if (c < 25) c = 25; // v620: very fine is covered by fine leg / third man; it used to be a free area
  const isDeep = n => SLOT_MAP[n] && SLOT_MAP[n][1] > .6;
  if (inn.spots.some(n => SLOT_MAP[n] && adf(SLOT_MAP[n][0], c) < 22 && isDeep(n) === deep)) return; // already covered
  const cand = Object.keys(SLOT_MAP).filter(n => isDeep(n) === deep && !inn.spots.includes(n)).sort((x, y) => adf(SLOT_MAP[x][0], c) - adf(SLOT_MAP[y][0], c));
  const tgt = cand[0]; if (!tgt || adf(SLOT_MAP[tgt][0], c) > 40) return;
  const basePen = fieldSpreadPen(inn.spots);
  const out = inn.spots.filter(n => isDeep(n) === deep && n !== "Slip")
    .sort((x, y) => fieldSpreadPen(inn.spots.map(n => n === x ? tgt : n)) - fieldSpreadPen(inn.spots.map(n => n === y ? tgt : n)) || adf(SLOT_MAP[y][0], c) - adf(SLOT_MAP[x][0], c));
  for (const o of out) {
    if (adf(SLOT_MAP[o][0], c) < 50) continue; // never strip the area we are protecting
    const sp = inn.spots.map(n => n === o ? tgt : n);
    if (!spotsLegal(sp, ph) && fieldSpreadPen(sp) <= basePen + 0.14) { /* v521: keep 360-deg balance when shifting */
      inn.spots = sp; inn.fld = fldOfSpots(sp); inn.shCnt = (inn.shCnt || 0) + 1; inn.fmv = { to: tgt, from: o, B: inn.B, why };
      say(m, why === "habit" ? `🧢 ${inn.bowl} captain has read ${last(inn.st)} — he keeps going to ${posName(c, deep)}, so ${tgt} moves across from ${o}.` : `🧢 ${last(inn.st)} keeps scoring through ${posName(c, deep)} — ${inn.bowl} captain moves ${o} to ${tgt}.`, "info");
      return;
    }
  }
}
function afterBall(m, now) {
  const inn = cur(m);
  if (m.nets) {
    if (m.nets.end || (inn && inn.B >= TB(m, inn))) return netsFinish(m);
    if (inn && inn.wp && m.nets.out != null && inn.bt[m.nets.out]) { /* nets: you're out — but you stay in and go again */
      const ob = m.nets.out; inn.bt[ob].out = ""; inn.W = Math.max(0, inn.W - 1); inn.wp = false; m.nets.out = null;
      if (inn.st == null) inn.st = ob; else if (inn.ns == null) inn.ns = ob;
    }
  }
  if (!inn || inningsOver(m)) return endInnings(m, now);
  if (inn.wp) {
    if (!inn.yet.length) return endInnings(m, now);
    const side = inn.bat;
    if (typeof auto === "function" && !(m.hum && m.hum[side])) { /* v312: a person batting picks the next batter (with Impact subs) — the computer only for computer sides */
      const nb = auto(m, true);
      if (nb != null && inn.yet.includes(nb)) {
        newBatter(m, nb, now);
        return true;
      }
    }
    return ask(m, "bat", now, 20000);
  }
  const legalOvs = inn.ov.filter(x => x !== "wd" && !String(x).startsWith("nb")).length;
  if (inn.B > 0 && legalOvs >= 6) { // six legal balls in this over (a wide or no-ball on the first ball of an over must not end it: B % 6 is still 0 then)
    const W = inn.bw[inn.bow] || { b: inn.B, r: inn.R, w: inn.W }, o = inn.ov, orr = overRuns(inn);
    const ovNum = Math.floor(inn.B / 6);
    if (m.fc && fcOverEnd(m, now)) return true;
    inn.lastOv = { n: ovNum, balls: o.slice(), r: orr, w: o.filter(x => String(x).endsWith("W")).length, bow: inn.bow, fig: `${Math.floor(W.b / 6)}-${W.r}-${W.w}`, at: inn.B, score: `${inn.R}/${inn.W}`, pm: (inn.pm || []).slice() }; inn.pm = [];
    say(m, `End of over ${ovNum}: ${inn.bat} ${inn.R}/${inn.W}. ${nm(inn.bow)} ${Math.floor(W.b / 6)}-${W.r}-${W.w}. (${o.join(" ")})`, "info");
    if (inn.st != null && inn.ns != null) [inn.st, inn.ns] = [inn.ns, inn.st];
    inn.prev = inn.bow; inn.bow = null; inn.ov = []; (inn.wm = inn.wm || []).push(inn.R);
    if (m._tacNext != null) { m.tac = m._tacNext; m._tacNext = undefined; say(m, m.tac ? "🎯 Pro Tactics controls are ON from this over." : "Classic controls from this over.", "info"); } /* host switched controls: takes effect between overs, never mid-ball */
    rainStop(m, inn);
    return ask(m, "bowler", now, bowlerMs(m, inn));
  }
  nextBall(m, now);
}
function nextBall(m, now, fieldReady) {
  const inn = cur(m);
  if (inn) {
    if (inn.st == null) {
      if (inn.ns != null && P[inn.ns]) {
        inn.st = inn.ns;
        inn.ns = inn.yet && inn.yet.length ? inn.yet.shift() : null;
      } else if (inn.yet && inn.yet.length) {
        inn.st = inn.yet.shift();
      }
    }
    if (inn.st != null && !inn.bt[inn.st]) {
      inn.bt[inn.st] = { r: 0, b: 0, f: 0, s: 0, out: "", pos: Object.keys(inn.bt).length + 1 };
    }
    if (inn.ns == null && inn.yet && inn.yet.length) {
      inn.ns = inn.yet.shift();
      if (inn.ns != null && !inn.bt[inn.ns]) {
        inn.bt[inn.ns] = { r: 0, b: 0, f: 0, s: 0, out: "", pos: Object.keys(inn.bt).length + 1 };
      }
    }
  }
  m.dv = null;
  if (inn && inn.B === 0 && m.cur === 0 && m.introW && !m.introD && !m.fast) { m.introD = 1; m.introT = now + 48000; } /* v601: the app shows the toss, the elevens, the huddle and the openers walking in; the first ball waits for it */
  if (m.sk) ask(m, "bowl", now, (m.bs || 30) * 1000);
  else {
    m.hint = hints(m, cur(m));
    ask(m, "ball", now, (m.bs || 30) * 1000);
  }
}
/* how each delivery is likely to go against THIS batter right now — averaged over what he might try, never peeking at his actual choice */
function intentPrior(m, inn) {
  const balls = TB(m, inn), death = inn.so || inn.B >= balls * .8, pp = inn.B < balls * .3;
  return death ? { def: .05, neu: .27, agg: .4, hard: .28 } : pp ? { def: .1, neu: .43, agg: .4, hard: .07 } : { def: .1, neu: .48, agg: .3, hard: .12 };
}
function expBall(m, inn, del, ln, pr, lam) {
  const bat = inn.st, bowl = inn.bow, missP = del === "york" ? clamp((.07 + (93 - bowlSkill(bowl)) * .011) * (special(bowl) && special(bowl).d === "york" ? .5 : 1), .03, .35) : 0;
  let R = 0, W = 0, why = null;
  for (const it in pr) for (const [eff, q] of missP ? [[del, 1 - missP], ["full", missP]] : [[del, 1]]) {
    const p = ballProbs(m, inn, bat, bowl, it, del, eff, ln), t = p.d + p[1] + p[2] + p[3] + p[4] + p[6] + p.w;
    if (eff === del && it === "neu") why = m._why;
    R += pr[it] * q * (p[1] + 2 * p[2] + 3 * p[3] + 4 * p[4] + 6 * p[6]) / t; W += pr[it] * q * p.w / t;
  }
  const hist = inn.dh[bowl] || []; let rep = 0; for (let k = hist.length - 1; k >= 0 && hist[k] === del; k--) rep++;
  return { r: R, w: W, v: R - (lam || 9) * W, why: (why || []).concat(rep >= 2 ? ["RP"] : []) };
}
function hints(m, inn) {
  if (!inn || inn.st == null || inn.bow == null) return null;
  const ks = (isSpin(inn.bow) ? SPIN_D : PACE).filter(k => !(k === "bounce" && (inn.bc || 0) >= 2)), pr = intentPrior(m, inn), o = {};
  const nbOn = !!NB_W && TB(m, inn) >= 12 && !(m.nbOff && m.nbOff[inn.bowl]), lam = nbOn && NB_OPT.lam ? nbWicketVal(m, inn) : 9; /* v371: the learned value of a wicket right now (was a flat 9 runs) */
  for (const k of ks) for (const ln of ["off", "st"]) { if (ln === "st" && k === "wide") continue; const e = expBall(m, inn, k, ln, pr, lam); o[k + "@" + ln] = { r: +(e.r * 6).toFixed(1), w: Math.round(e.w * 100), v: e.v, why: e.why.filter(x => x !== "N" && x !== "PR" && x !== "L:st").slice(0, 2) }; }
  if (nbOn && NB_OPT.look && !m.sk) { /* v371 set-ups: look one ball ahead. Bowling this ball now changes what works next ball (repetition, surprise after dots), so value = now + half of the best follow-up */
    const bow = inn.bow, h0 = (inn.dh[bow] || []).slice(), nextBest = () => { let b = 1e9; for (const k of ks) for (const ln of ["off", "st"]) { if (ln === "st" && k === "wide") continue; const e = expBall(m, inn, k, ln, pr, lam); if (e.v < b) b = e.v; } return b; };
    const base = nextBest(), cand = Object.keys(o).sort((a, b) => o[a].v - o[b].v).slice(0, 4), seen = {};
    for (const key of cand) { const k = key.split("@")[0]; if (seen[k] == null) { inn.dh[bow] = h0.concat([k]); try { seen[k] = nextBest() - base; } finally { inn.dh[bow] = h0; } } o[key].v2 = +(o[key].v + .5 * seen[k]).toFixed(4); }
    for (const key in o) if (o[key].v2 == null) o[key].v2 = o[key].v + .5 * Math.max(0, ...Object.values(seen)); }
  o._lam = +lam.toFixed(1);
  for (const ln of ["off", "st"]) { // rank within each line
    const keys = Object.keys(o).filter(k => k.endsWith("@" + ln) || (ln === "st" && k === "wide@off")).sort((a, b) => o[a].v - o[b].v);
    const best = o[keys[0]].v, worst = o[keys[keys.length - 1]].v;
    keys.forEach((k, j) => { const t = o[k].v; (o[k].tag = o[k].tag || {})[ln] = j < 2 && t < best + .12 ? "good" : j === keys.length - 1 && worst - best > .15 ? "risky" : ""; });
  }
  return o;
}
/* v373 self-learning: every innings played is kept as training data for the neural brain (state at each ball + runs that came after) */
let NBD_NEW = [];
const NBS_W = new WeakMap(); /* per-innings samples kept off the match object so they never travel to phones */
function nbRec(m, inn) { wpRec(m, inn); if (!inn || inn.so || m.nets || m.fc || m.cur > 1 || inn.st == null) return; let S = NBS_W.get(inn); if (!S) { S = { b: -1, s: [] }; NBS_W.set(inn, S); } if (S.b === inn.B) return; S.b = inn.B; try { const f = nbFeat(m, inn); S.s.push([f.R, f.x.map(v => +v.toFixed(3))]); } catch (e) { } }
function nbFlush(m, inn) { const S = inn && NBS_W.get(inn); if (!S) return; for (const [r0, x] of S.s) NBD_NEW.push({ x, y: inn.R - r0 }); NBS_W.delete(inn); if (NBD_NEW.length > 30000) NBD_NEW.splice(0, NBD_NEW.length - 30000); }
const nbTake = () => { const o = NBD_NEW; NBD_NEW = []; return o; };
function endInnings(m, now) {
  try { nbFlush(m, cur(m)); } catch (e) { }
  if (m.fc) return fcEnd(m, now);
  const inn = cur(m);
  if (m.cur%2===0) {
    const so = m.cur >= 2;
    say(m, so ? `Super Over: ${inn.bat} ${inn.R}/${inn.W}. ${inn.bowl} need ${inn.R + 1} from 6 balls.` : `Innings over: ${inn.bat} ${inn.R}/${inn.W} in ${ovs(inn.B)} overs. ${m.inn[0].bowl} need ${inn.R + 1}.`, "info");
    m.ph = "brk"; return ask(m, "brk", now, m.fast ? 4000 : so ? 8000 : 15000);
  }
  const a = m.inn[m.cur - 1], b = m.inn[m.cur];
  let w, txt;
  if (m.cur === 1) {
    if (b.R >= m.tgt) { w = b.bat; const wl = b.xi.length - 1 - b.W; const bl = m.ov * 6 - b.B; txt = `${w} won by ${wl} wicket${wl === 1 ? "" : "s"} (${bl} ball${bl === 1 ? "" : "s"} left)`; }
    else if (b.R === m.tgt - 1) {
      m.so = 1; say(m, `Scores level${m.rain ? " by DLS" : ""} on ${b.R}! It's going to a SUPER OVER!`, "res");
      m.ph = "brk"; return ask(m, "brk", now, m.fast ? 4000 : 8000);
    } else { w = a.bat; const d = m.tgt - 1 - b.R; txt = `${w} won by ${d} run${d === 1 ? "" : "s"}`; }
    if (txt && m.rain) txt += " (DLS)";
  } else {
    const main = m.inn[0].R;
    if (b.R >= m.tgt) w = b.bat; else if (b.R < a.R) w = a.bat;
    else {
      m.so=1;
      say(m,"Super Over tied. "+b.bat+" bat first in the next Super Over.","res");
      m.ph="brk"; return ask(m,"brk",now,m.fast?4000:8000);
    }
    if (!txt) txt = `${w} won the Super Over (scores were level on ${main})`;
  }
  const imp = {};
  m.inn.forEach(I => { for (const k in I.bt) imp[k] = (imp[k] || 0) + I.bt[k].r + (I.bt[k].r >= 30 ? 10 : 0); for (const k in I.bw) imp[k] = (imp[k] || 0) + I.bw[k].w * 22 - Math.max(0, I.bw[k].r - I.bw[k].b * 1.3) * .5; });
  const pom = Object.keys(imp).sort((x, y) => imp[y] - imp[x])[0];
  if (m.inn[1] && m.tgt) wpEnd(m, m.inn[1].R >= m.tgt);
  m.res = { w, txt, pom: pom != null ? Number(pom) : null, so: !!m.so };
  try { wpFlush(m, w); } catch (e) {}
  try { banditFlush(m, w); } catch (e) {}
  try { cfrFlush(m, w); } catch (e) {}
  try { if (!m.nets) m.learnt = mindLearnt(m); } catch (e) { } /* v370 */
  m.ph = "done"; m.need = "done"; m.dl = 0; say(m, `🏆 ${txt}${pom != null ? ` · Player of the match: ${nm(Number(pom))}` : ""}`, "res");
}
const ovs = b => `${Math.floor(b / 6)}${b % 6 ? "." + (b % 6) : ""}`;


/* ============ v317 FIRST-CLASS (multi-day) MATCHES — Career mode ============
   Two innings a side, no overs limit per innings; 90 overs a day in three sessions; declarations, the follow-on,
   wins by an innings / runs / wickets, and draws when time runs out. Only the clock and ten wickets end an innings. */
const _b573 = (e, d) => (process.env[e] || d).split("|").map(x => x.split(",").map(Number)); /* [four, six, wicket, dot] per phase: powerplay | middle | death */
const HUM600 = { easy: [.92, .84, 1.08, 1.1], normal: [.8, .62, 1.25, 1.35], hard: [.67, .47, 1.4, 1.7], legend: [.58, .39, 1.5, 2] }; /* fours, sixes, wickets, dots for a person batting in Pro Tactics */
const BAL573 = { 20: _b573("BAL20", "1.35,2.2,.60,.85|1.25,2.2,.58,.80|1.9,3.6,1.0,.70"), 10: _b573("BAL10", "1.5,2.4,.95,.78|1.55,2.7,.95,.72|2.3,4.4,1.05,.62") };
const OD_K = (process.env.OD_K || ".7,.55,1.3,.6").split(",").map(Number), FC_OVD = 90, FC_FW = +(process.env.FC_FW || .45), FC_K = (process.env.FC_K || ".6,.35,.9,1.4").split(",").map(Number);
function fcSetup(m, days) { m.fc = { days: days || 4, fo: 0, ses: 0, day: 1, s: 0 }; m.ov = 90; return m; }
function fcUsed(m) { let b = 0; (m.inn || []).forEach((I, k) => { if (I) b += I.B + (k < m.cur ? 12 : 0); }); return b; } /* 2 overs lost at each change of innings */
const fcLeft = m => m.fc.days * FC_OVD * 6 - fcUsed(m);
const fcRuns = (m, team) => (m.inn || []).reduce((s, I) => s + (I && I.bat === team ? I.R : 0), 0);
const fcOther = (m, t) => t === m.a ? m.b : m.a;
function fcSpell(inn, i, o) { const lo = inn.lo || []; let n = 0; for (let k = o - 2; k >= 0 && lo[k] === i; k -= 2) n++; return n; }
function fcRest(inn, i, o) { const lo = inn.lo || []; for (let k = o - 1; k >= 0; k--) if (lo[k] === i) return o - 1 - k; return 99; }
function fcFresh(inn, i, o) { const sp = isSpin(i), n = fcSpell(inn, i, o); if (n >= (sp ? 12 : 7)) return false; if (n === 0) { const r = fcRest(inn, i, o); if (r < 99 && r < (sp ? 3 : 5)) return false; } return true; }
function fcStart(m, k, now) {
  const t0 = m.inn[0] && m.inn[0].bat, t1 = t0 && fcOther(m, t0);
  const batT = k === 0 ? m.first : k === 1 ? fcOther(m, m.first) : k === 2 ? (m.fc.fo ? t1 : t0) : fcOther(m, m.inn[2].bat), bowlT = fcOther(m, batT);
  m.inn[k] = newInnings(batT, bowlT, m.xi[batT], m.xi[bowlT]); m.inn[k].so = false; m.cur = k; m.ph = "inn"; m.last = null; m.dv = null;
  if (k === 3) m.tgt = fcRuns(m, bowlT) - fcRuns(m, batT) + 1; else m.tgt = undefined;
  const ovl = Math.floor(fcLeft(m) / 6);
  say(m, k === 0 ? `${batT} will bat first. A ${m.fc.days}-day match: two innings each, ${FC_OVD} overs a day.`
    : k === 1 ? `${batT} begin their reply, ${m.inn[0].R} behind.`
    : k === 2 ? (m.fc.fo ? `${batT} follow on, ${fcRuns(m, bowlT) - fcRuns(m, batT)} behind.` : `${batT} bat again with a lead of ${fcRuns(m, batT) - fcRuns(m, bowlT)}.`)
    : `${batT} need ${m.tgt} to win. About ${ovl} overs left in the match.`, "info");
  ask(m, "open", now, 15000);
}
function fcFinish(m, w, txt) {
  const imp = {};
  m.inn.forEach(I => { if (!I) return; for (const k in I.bt) imp[k] = (imp[k] || 0) + I.bt[k].r + (I.bt[k].r >= 50 ? 15 : 0); for (const k in I.bw) imp[k] = (imp[k] || 0) + I.bw[k].w * 20; });
  const pom = Object.keys(imp).sort((x, y) => imp[y] - imp[x])[0];
  m.res = { w, txt, pom: pom != null ? Number(pom) : null, so: false, draw: !w };
  try { if (!m.nets) m.learnt = mindLearnt(m); } catch (e) { } /* v370 */
  m.ph = "done"; m.need = "done"; m.dl = 0; say(m, `🏆 ${txt}${pom != null ? ` · Player of the match: ${nm(Number(pom))}` : ""}`, "res");
}
function fcEnd(m, now) {
  const k = m.cur, inn = cur(m), all = Math.max(1, inn.xi.length - 1), out = inn.W >= all, tl = fcLeft(m) <= 0;
  const bat = inn.bat, oth = fcOther(m, bat);
  say(m, `${inn.dec ? "Declared" : out ? "All out" : "Close"}: ${bat} ${inn.R}/${inn.W} in ${ovs(inn.B)} overs.`, "info");
  if (k === 3) {
    if (inn.R >= m.tgt) { const wl = all - inn.W; return fcFinish(m, bat, `${bat} won by ${wl} wicket${wl === 1 ? "" : "s"}`); }
    if (out) { const d = m.tgt - 1 - inn.R; return d === 0 ? fcFinish(m, null, "Match tied!") : fcFinish(m, oth, `${oth} won by ${d} run${d === 1 ? "" : "s"}`); }
    return fcFinish(m, null, `Match drawn — ${bat} ${inn.R}/${inn.W}, needing ${m.tgt - inn.R} more`);
  }
  if (k === 2) {
    const lead = fcRuns(m, bat) - fcRuns(m, oth);
    if (lead < 0 && (out || inn.dec)) return fcFinish(m, oth, `${oth} won by an innings and ${-lead} run${lead === -1 ? "" : "s"}`);
    if (tl) return fcFinish(m, null, "Match drawn");
  } else if (tl) return fcFinish(m, null, k === 0 ? "Match drawn — time ran out in the first innings" : `Match drawn — ${m.inn[0].bat} led by ${m.inn[0].R - inn.R} on first innings`);
  if (k === 1) {
    const lead = m.inn[0].R - inn.R, need = m.fc.days >= 5 ? 200 : 150;
    if (lead >= need && fcLeft(m) / 6 >= 110) { m.fc.fo = 1; say(m, `${oth} lead by ${lead} and enforce the follow-on!`, "info"); }
    else if (lead > 0) say(m, `${oth} lead by ${lead} on first innings.`, "info");
    else if (lead < 0) say(m, `${bat} take a first-innings lead of ${-lead}.`, "info");
  }
  m.ph = "brk"; return ask(m, "brk", now, m.fast ? 3000 : 7000);
}
function fcOverEnd(m, now) { /* sessions and declarations, checked at the end of every over */
  const used = fcUsed(m), day = Math.floor(used / (FC_OVD * 6)) + 1, ses = Math.floor((used % (FC_OVD * 6)) / (FC_OVD * 2)), key = day * 3 + ses, inn = cur(m);
  if (m.fc.s && key !== m.fc.s && day <= m.fc.days) {
    const sc = `${inn.bat} ${inn.R}/${inn.W}`;
    say(m, ses === 0 ? `🌙 Stumps on day ${day - 1}: ${sc}. Day ${day} starts in the morning.` : ses === 1 ? `🍽️ Lunch on day ${day}: ${sc}.` : `☕ Tea on day ${day}: ${sc}.`, "info");
  }
  m.fc.s = key; m.fc.day = Math.min(day, m.fc.days); m.fc.ses = ses;
  const k = m.cur, left = fcLeft(m) / 6, bat = inn.bat, lead = fcRuns(m, bat) - fcRuns(m, fcOther(m, bat)), all = Math.max(1, inn.xi.length - 1);
  if (inn.W >= all) return false;
  let dec = false;
  if (k === 0) dec = inn.R >= 620 || (inn.R >= 480 && inn.B >= 150 * 6) || (inn.R >= 400 && left < m.fc.days * FC_OVD * .45);
  else if (k === 1) dec = lead >= 180 && inn.R >= 520 && left < 160;
  else if (k === 2 && !m.fc.fo) dec = lead > 0 && (lead >= 420 || (lead >= 320 && left <= 120) || (lead >= 250 && left <= 90) || (lead >= 190 && left <= 65) || (lead >= 140 && left <= 45));
  if (!dec) return false;
  inn.dec = true; say(m, `📣 ${bat} declare at ${inn.R}/${inn.W}!`, "w");
  endInnings(m, now); return true;
}
function fcIntent(m, inn) {
  const k = m.cur, i = inn.st, sk = batSkill(i), B = inn.bt[i] || { b: 0 }, set = B.b >= 25;
  let w = { def: 44, neu: 48, agg: 7, hard: 1 };
  const left = fcLeft(m) / 6, lead = fcRuns(m, inn.bat) - fcRuns(m, fcOther(m, inn.bat));
  if (k === 3) { const need = m.tgt - inn.R, rr = need / Math.max(1, left); if (inn.W >= 7 || rr > 6) w = { def: 70, neu: 28, agg: 2, hard: 0 }; else if (rr > 3.6) w = { def: 18, neu: 46, agg: 29, hard: 7 }; else if (rr > 2.8) w = { def: 30, neu: 52, agg: 16, hard: 2 }; }
  else if (k === 2 && !m.fc.fo && lead > 120) w = { def: 16, neu: 50, agg: 27, hard: 7 };
  else if (k === 0 && inn.R >= 380) w = { def: 26, neu: 52, agg: 18, hard: 4 };
  if (!set && k !== 3) { w.def += 10; w.agg *= .6; w.hard *= .4; }
  if (sk < 55) { w.def += 18; w.agg *= .5; w.hard = 0; }
  let r = rnd() * (w.def + w.neu + w.agg + w.hard);
  for (const x of ["def", "neu", "agg", "hard"]) { r -= w[x]; if (r < 0) return x; }
  return "neu";
}

/* advance a match: CPU decisions for offline sides, timeouts, pauses. Returns true if anything changed. */
function batImpWait(m, now, online) {
  if (!process.env.IMP_EO) return false; /* v312: no Impact question at the end of every over — the batting side brings its sub in at a wicket (or before the innings) */
  const I = cur(m);
  return !!(m.need === "bowler" && I && online && online(I.bat) && !online(I.bowl) && !m.imp[I.bat] && I.yet && I.yet.length && I.B > 0 && m.impSkip !== m.cur && impBatters(m, I.bat).length && now < Math.max(m.at + 15000, m.impHoldAt && m.impHoldAt >= m.at ? m.impHoldAt + 20000 : 0));
}
/* v613 no clock for people: while the match waits for a person who is here, nothing runs out and the computer never plays for him */
const brkWait613 = (m, now, online) => !!(m.need === "brk" && m.br9 && online && now < m.at + 1800000 && Object.keys(m.br9).some(k => m.br9[k] === 0 && online(k)));
function waits613(m, online) {
  if (!online || m.fast || m.cr || m.tossHold) return false; const I = cur(m);
  if (m.need === "ball") return !!(I && m.ch && ((!m.ch.bowl && online(I.bowl)) || (!m.ch.bat && online(I.bat))));
  if (["call", "dec", "open", "bat", "bowler", "bowl"].includes(m.need)) { const k = sideFor(m); return !!(k && online(k)); }
  return false;
}
function step(m, now, online) {
  if (m.ph === "done") return false;
  m.nc = online && !m.fast && !m.cr && (online(m.a) || online(m.b)) ? 1 : 0;
  if (!m.introT && m.dl && now >= m.dl - 1000 && waits613(m, online)) m.dl = now + (m.bs || 30) * 1000;
  const hasHuman = !!(online && (online(m.a) || online(m.b)));
  let didStep = false;
  if (m.introT) {
    const wait601 = [m.a, m.b].filter(k => m.aiT && !m.aiT[k] && online && online(k) && !(m.introR || []).includes(k));
    if (now >= m.introT || !wait601.length) { m.introT = 0; m.at = now; if (m.need === "ball" || m.need === "bowl") m.dl = now + (m.bs || 30) * 1000; }
    else if (m.need === "ball" || m.need === "bowl") { m.dl = Math.max(m.dl, m.introT + (m.bs || 30) * 1000); return false; }
  }
  if (m.need === "pause") {
    if (now >= m.dl) {
      try { aiShiftField(m, online); } catch (e) { /* never block a match */ }
      afterBall(m, now);
      if (!hasHuman || m.ph === "done") return true;
      didStep = true;
    } else return false;
  }
  if (m.need === "xi" && m.ts) {
    for (const team of [m.a, m.b]) if (!m.ts[team] && (!online || !online(team))) m.ts[team] = sheetFor(m, team);
    const waitHumXi = hasHuman && [m.a, m.b].some(tm => !m.ts[tm] && online(tm) && (!m.aiT || !m.aiT[tm]));
    if ((m.ts[m.a] && m.ts[m.b]) || (!waitHumXi && m.dl && now >= m.dl)) { applySheets(m, now); return true; }
    return false;
  }
  if (m.need === "brk") {
    if (now >= m.dl && !brkWait613(m, now, online)) {
      startInnings(m, m.cur + 1, now);
      if (!hasHuman || m.ph === "done") return true;
      didStep = true;
    } else return didStep;
  }
  if (hasHuman || (m.cr && !crIsCapt(m))) {
    for (let g = 0; g < 4 && m.ph !== "done"; g++) {
      const s0 = sideFor(m);
      if (s0 && !["ball", "pause", "brk", "hit", "bowl"].includes(m.need) && !online(s0)) {
        if (batImpWait(m, now, online)) break; /* give a human batting side a few seconds at the end of the over to bring in its Impact Player */
        submit(m, s0, m.need, auto(m, true), now);
        didStep = true;
      } else break;
    }
  }
  if (m.need === "ball") {
    const inn = cur(m); let ch = false;
    // 1. Batter auto-intent: in Pro Tactics, ONLY starts once bowler has chosen AND countdown timer expires
    if (!m.ch.bat && (m.tac ? m.ch.bowl && (!online(inn.bat) || (m.dl && now >= m.dl)) : (!online(inn.bat) || (m.dl && now >= m.dl)))) {
      if (m.tac && online(inn.bat) && m.ch.prePwr == null) m.ch.prePwr = "leave"; /* v363: a person who doesn't touch the screen leaves the ball (shoulders arms); a quick tap is the block */
      if (m.tac && online(inn.bat) && m.ch.prePwr != null) {
        /* v296: a person who set up a shot this ball gets exactly that. If they never touched the wheel this ball (away, or let the timer run),
           the Smart AI picks a proper shot for the ball and the field instead of replaying the last direction every ball (that was why "AI"
           batting kept playing only late cuts and leg-side flicks behind square) */
        // Human batter in Pro Tactics: if they didn't move the inside button, it means they want to BLOCK ("def")!
        // If they dragged and kept the button in a direction (or Leave), honor their exact prebat state!
        const pwr = m.ch.prePwr || "def";
        m.ch.stance = (m.ch.preStance != null && isFinite(m.ch.preStance)) ? m.ch.preStance : 0;
        m.ch.pwr = pwr;
        m.ch.foot = pwr === "leave" ? 0 : (m.ch.preFoot || 0);
        m.ch.autoBat = false;
        if (pwr === "leave") {
          m.ch.bat = "def";
          m.ch.shot = "leave";
          m.ch.side = "off";
        } else if (pwr === "def") {
          m.ch.bat = "def";
          m.ch.shot = "def";
          m.ch.side = "any";
        } else {
          const wang = (m.ch.preWang != null && isFinite(m.ch.preWang)) ? m.ch.preWang : 180;
          m.ch.wang = wang;
          const spPre = isSpin(inn.bow), ayPre = fwAy(m.ch.ay, m.ch.foot, spPre);
          const rawAxPre = m.ch.ax != null && isFinite(m.ch.ax) ? m.ch.ax : (m.ch.line === "off" ? 0.25 : m.ch.line === "leg" ? -0.22 : 0);
          const effAxPre = rawAxPre - (Number(m.ch.stance) || 0) * 0.85 + arrShift(m, inn.bow, m.ch.ay);
          const bLnPre = effAxPre > 0.14 ? "off" : effAxPre < -0.14 ? "leg" : (m.ch.line || "st");
          const zPre = (ayPre != null && isFinite(ayPre)) ? (spPre ? (ayPre < 0.16 ? "york" : ayPre < 0.30 ? "full" : ayPre < 0.46 ? "good" : "short") : lenZone(ayPre)) : null;
          const autoSh = autoShotFromWheel(inn.st, inn.bow, m.ch.bowl || "good", zPre, bLnPre, effAxPre, pwr, wang);
          m.ch.shot = autoSh;
          m.ch.bat = pwr === "hard" ? "hard" : pwr === "rot" ? "neu" : "agg";
          m.ch.side = SHOT_SIDE[autoSh] || ((wang >= 15 && wang < 156) ? "off" : (wang > 204 || wang < 15) ? "leg" : "any");
        }
        ch = true;
      } else {
      const it0 = aiIntent(m, inn);
      m.ch.bat = it0; m.ch.autoBat = online(inn.bat); m.ch.aiAim = 1;
      if (m.tac) {
        const _rawDel = m.ch.bowl || "good", rawLn = m.ch.line || "off", prof = shotProf(inn.st), sp = isSpin(inn.bow);
        const bDel = ["slow", "googly", "arm", "carrom", "flight"].includes(_rawDel) ? (sp ? "stock" : "good") : _rawDel;
        const zTac = (m.ch.ay != null && isFinite(m.ch.ay)) ? lenZone(m.ch.ay) : null;
        const rawAx = m.ch.ax != null && isFinite(m.ch.ax) ? m.ch.ax : (rawLn === "off" ? 0.24 : rawLn === "leg" ? -0.20 : 0.0);
        const sd0 = aiSide(m, inn); // open side of the field ("off" or "leg")
        // Dynamic AI Crease Movement:
        // - Against spin or middle-stump balls, AI actively moves around the crease:
        //   * Back away to leg (-0.26..-0.32) to open up the off-side and carve/loft over cover/point
        //   * Shuffle across to off (+0.24..+0.30) to sweep, slog-sweep, paddle, or whip through midwicket
        //   * Stay balanced (0) to dance down the track (charge) or punch/drive straight
        const smartShot = FE(m, inn.bat, "sf") || FL(m, inn.bat, "fg") || hardLv(m, inn.bat) || !(m.bth && m.bth[inn.bat]);
        if (!smartShot) {
          // Baseline starting brain (before learning x_sf / fg): static guard and uncalibrated shot choice
          m.ch.stance = 0;
          m.ch.pwr = it0 === "def" ? "def" : it0 === "neu" ? "neu" : it0 === "agg" ? "neu" : "hard";
          const naivePool = sp ? ["drive", "sweep", "cut", "flick", "pull", "sdrive"] : ["drive", "cut", "pull", "flick", "sdrive", "loft"];
          const shNaive = it0 === "def" ? "def" : pick(naivePool);
          m.ch.shot = shNaive;
          m.ch.side = SHOT_SIDE[shNaive] || pick(["off", "leg", "any"]);
        } else {
          // v519: Sharper AI perception & disciplined stance (stopped blind ±0.20 shuffles that triggered self-inflicted exposed_stumps)
          const aiLvlBoost = hardLv(m, inn.bat) ? 0.12 : 0.04;
          const readSk = clamp(0.62 + aiLvlBoost + (effBatRating(m, inn, inn.st) - effBowlRating(m, inn, inn.bow)) * 0.018, 0.35, 0.94);
          const isVarB = ["slow", "googly", "arm", "carrom", "offc", "legc", "york", "bounce"].includes(_rawDel) || ["offc", "legc", "slow", "googly", "carrom", "arm"].includes(m.ch.vtype);
          const axErr = (rnd() - 0.5) * (isVarB ? 0.11 : 0.06) * (1.18 - readSk);
          const ayErr = (rnd() - 0.5) * (isVarB ? 0.12 : 0.07) * (1.18 - readSk);
          const pAx = rawAx + axErr;
          const pAy = (m.ch.ay != null && isFinite(m.ch.ay)) ? clamp(m.ch.ay + ayErr, 0.02, 0.96) : null;
          let stc = 0;
          if (it0 !== "def") {
            // v519: subtle, line-aware guard shifts (<=0.14) so AI gains reach without exposing stumps blindly
            if (pAx > 0.26 && rnd() < 0.40) stc = 0.14;
            else if (sp && sd0 === "leg" && (prof.sweep || prof.spinHitter) && pAx >= -0.05 && rnd() < 0.24) stc = 0.14;
            else if (sd0 === "off" && pAx <= 0.12 && rnd() < 0.18) stc = -0.12;
          }
          m.ch.stance = stc;
          const WLai = wideLines(m);
          const widePast = pAx > WLai.off + 0.04 ? (pAx - WLai.off) : pAx < WLai.leg - 0.04 ? (WLai.leg - pAx) : 0;
          const chaseWide = widePast > 0 && widePast < 0.12 && (it0 === "hard" || it0 === "agg") && rnd() < (it0 === "hard" ? 0.35 : 0.22);
          if (widePast > 0 && !chaseWide) {
            m.ch.pwr = "leave";
            m.ch.bat = "def";
            m.ch.shot = "leave";
            m.ch.side = "off";
            ch = true;
          } else {
          const effAx = pAx - stc * 0.85 + arrShift(m, inn.bow, pAy);
          const bLn = effAx > 0.14 ? "off" : effAx < -0.14 ? "leg" : rawLn;
          const zRead = pAy != null ? (sp ? (pAy < 0.16 ? "york" : pAy < 0.30 ? "full" : pAy < 0.46 ? "good" : "short") : lenZone(pAy)) : zTac;
          const isYorkB = !sp && (pAy != null ? pAy < 0.17 : bDel === "york");
          const TBa = TB(m, inn), deathA = inn.B >= TBa * .8, ppA = inn.B < TBa * .3, BtA = inn.bt[inn.st], setA = BtA && BtA.b >= 12, loftBall = pAy != null && (sp ? pAy < 0.30 || pAy >= 0.46 : (pAy >= 0.15 && pAy < 0.35) || (pAy >= 0.58 && pAy < 0.80));
          const reqA = m.cur > 0 && m.tgt > 0 ? ((m.tgt - inn.R) * 6 / Math.max(1, TBa - inn.B)) : 0;
          const wBrake = (!deathA && reqA < 10.5 && inn.W >= 5) ? 0.45 : (!deathA && reqA < 9.5 && inn.W >= 3) ? 0.72 : 1.0; // v519: don't crawl when chasing a steep RRR
          const hN = (AIK.hN + (deathA ? AIK.hDeath : 0) + (setA ? AIK.hSet : 0) + (loftBall ? AIK.hLoft : 0) + (ppA ? AIK.hPP : 0)) * wBrake, hA = Math.min(.9, (AIK.hA + (deathA ? .15 : 0) + (loftBall ? .1 : 0)) * wBrake);
          m.ch.pwr = it0 === "def" ? "def" : isYorkB && !prof.heli && !prof.scoop && rnd() < readSk ? "neu" : it0 === "neu" ? (rnd() < hN ? "hard" : rnd() < .28 ? "rot" : "neu") : it0 === "agg" ? (rnd() < hA ? "hard" : "neu") : "hard";
          if (m.nets && m.nets.mode === "bowl" && it0 !== "def") { /* nets drill: the net batter's mood */
            if (m.nets.drill === "hitter") { m.ch.pwr = rnd() < .8 ? "hard" : "neu"; m.ch.bat = m.ch.pwr === "hard" ? "hard" : "agg"; }
            else if (m.nets.drill === "watchful") { m.ch.pwr = rnd() < .55 ? "rot" : "neu"; m.ch.bat = "neu"; }
          }
          const rec = (inn.shHist = inn.shHist || []);
          const bHistAI = (inn.batShHist && inn.batShHist[inn.st]) || [];
          const lastAI = bHistAI.length ? bHistAI[bHistAI.length - 1] : null;
          let dirPref = bLn === "off" ? (sd0 === "off" || effAx > 0.16 ? "off" : "straight") : bLn === "leg" ? (sd0 === "leg" || effAx < -0.16 ? "leg" : "straight") : (sd0 === "off" || sd0 === "leg" ? sd0 : "straight");
          if (effAx <= 0.02) {
            dirPref = (lastAI && (lastAI.shot === "flick" || lastAI.shot === "sweep") && rnd() < 0.65) ? "straight" : "leg";
          } else if (effAx >= 0.15) {
            dirPref = (lastAI && (lastAI.shot === "drive" || lastAI.shot === "cut") && rnd() < 0.55) ? "straight" : "off";
          } else if (lastAI && lastAI.shot) {
            const lastSide = SHOT_SIDE[lastAI.shot] || "any";
            if ((lastSide === "any" && dirPref === "straight") || (lastSide === dirPref && rnd() < 0.65)) {
              dirPref = dirPref === "straight" ? (effAx >= 0.04 ? "off" : "leg") : "straight";
            }
          }
          let sh = it0 === "def" ? "def" : bestShotFor(dirPref, bDel, zRead, bLn, sp, prof, m.ch.pwr === "hard", lastAI && lastAI.shot ? rec.concat([lastAI.shot, lastAI.shot]) : rec);
          /* v374: never charge a quicker arm ball or a googly, and never play the same shot 3 times running */
          if (sp && (bDel === "arm" || bDel === "googly") && sh === "charge") { sh = bLn === "leg" ? "flick" : "sdrive"; if (m.ch.pwr === "hard") m.ch.pwr = "neu"; }
          if (sh !== "def" && bHistAI.length >= 1 && (sh === "charge" || sh === "heli") && bHistAI[bHistAI.length - 1].shot === sh) {
            const alts = bLn === "off" ? ["drive", "sdrive", "loft", "cut"] : bLn === "leg" ? ["flick", "on_drive", "sdrive"] : ["sdrive", "drive", "flick", "loft"];
            sh = alts.find(a => a !== sh) || "sdrive";
          }
          if (sh !== "def" && bHistAI.length >= 2 && bHistAI[bHistAI.length - 1].shot === sh && bHistAI[bHistAI.length - 2].shot === sh) {
            const alts = bLn === "off" ? ["drive", "punch", "sdrive", "cut"] : bLn === "leg" ? ["flick", "on_drive", "sdrive"] : ["sdrive", "punch", "flick", "drive"];
            sh = alts.find(a => a !== sh) || "sdrive"; if (m.ch.pwr === "hard" && !deathA) m.ch.pwr = "neu";
          }
          rec.push(sh); if (rec.length > 5) rec.shift();
          m.ch.shot = sh;
          m.ch.side = SHOT_SIDE[sh] || (dirPref === "straight" ? "any" : dirPref);
          // v519: AI actively uses footwork (Front/Back/Advance) matching its length read, just like human players
          if (pAy != null && sh !== "leave") {
            if (sh === "charge" && sp && pAy < 0.44) m.ch.foot = 2;
            else if (sp ? (pAy >= 0.44) : (pAy >= 0.56)) m.ch.foot = -1;
            else if (sp ? (pAy < 0.36) : (pAy < 0.44)) m.ch.foot = 1;
            else m.ch.foot = 0;
          }
          // Aim exact 360-degree wheel angle into the widest open gap in that shot region!
          if (sh !== "def" && inn.spots) {
            const reg0 = SHOT_REG[sh] || (m.ch.side === "off" ? "cover" : m.ch.side === "leg" ? "leg" : "straight");
            const [loA, hiA] = REG[reg0] || [120, 240];
            let bestA = (loA + hiA) / 2, bestG = -1;
            for (let q = 0; q <= 6; q++) {
              const candA = loA + (hiA - loA) * (q / 6);
              const g0 = gaps(candA, inn.fld, inn.spots);
              const scoreG = (m.ch.pwr === "hard" ? g0.deep * 1.5 : g0.deep) + g0.inner * 0.6;
              if (scoreG > bestG) { bestG = scoreG; bestA = candA; }
            }
            m.ch.wang = Math.round(bestA);
          }
          }
        }
      }
      ch = true;
      }
    }
    // 2. Bowler auto-delivery: in Pro Tactics, only auto-bowls if offline or if 1-min timer was started and expired
    const bowlTimeout = m.dl > 0 && now >= m.dl;
    if (!m.ch.bowl && (!online(inn.bowl) || bowlTimeout)) {
      let d0, vt, sw, ax, ay, line0 = m.aiLine || "off";
      /* the computer bowler plays by the same anti-spam rules as people, so it mixes up spot, length and variation instead of feeding the batter the same ball (it used to get punished for its own repetition) */
      for (let tryN = 0; tryN < 7; tryN++) {
      d0 = aiDelivery(m, inn); line0=m.aiLine||"off"; m.ch.bowl = d0; m.ch.line = tryN > 2 && d0 !== "wide" ? ["off", "st", "leg"][tryN % 3] : line0;
      if (m.tac) {
        if (!tactical35.has(m) && d0 !== "wide" && rnd() < .15) m.ch.line = "leg";
        const sp = isSpin(inn.bow), ars = arsenal(inn.bow);
        vt = sp ? (d0 === "googly" ? (ars.includes("K") && rnd() < .4 ? "carrom" : "googly") : d0 === "arm" ? "arm" : "stock")
          : (d0 === "slow" ? "slow" : (d0 === "good" && (ars.includes("C") || ars.includes("L")) && rnd() < .32) ? (ars.includes("C") ? "offc" : "legc") : (d0 === "good" && rnd() < .22) ? "wobble" : "pace");
        sw = sp ? (d0 === "flight" ? "flight" : d0 === "arm" ? "arm" : "turnIn")
          : ((d0 === "bounce" || vt !== "pace") ? "seam" : (m.ch.line === "off" && ars.includes("O") ? "out" : m.ch.line !== "off" && ars.includes("I") ? "in" : "seam"));
        if (vt === "offc") sw = "offc"; else if (vt === "legc") sw = "legc"; else if (vt === "wobble") sw = "wobble"; else if (vt === "carrom") sw = "turnAway";
        ax = d0 === "wide" ? +(wideLines(m).off - 0.10 + rnd() * 0.07).toFixed(3) : m.ch.line === "off" ? +(0.14 + rnd() * 0.20).toFixed(3) : m.ch.line === "leg" ? -(0.12 + rnd() * 0.16).toFixed(3) : +((rnd() - 0.5) * 0.15).toFixed(3); // v519: tighter off-stump channel (less free width)
        const lastSp = inn.spotHist && inn.spotHist[inn.bow] && inn.spotHist[inn.bow][inn.spotHist[inn.bow].length - 1];
        if (d0 !== "wide" && lastSp && Math.abs(ax - lastSp.ax) < 0.09) ax = +(clamp(ax + (ax > 0.26 ? -0.13 : 0.13), -0.35, 0.46)).toFixed(3);
        // lengths: mostly a good length, but a full swinging one early, the odd one dragged back of a length, and a spinner who tosses some right up
        const lv0 = rnd(), swingy = !sp && (sw === "out" || sw === "in") && inn.B < TB(m, inn) * .3;
        ay = sp ? (d0 === "flight" ? +(0.16 + rnd() * 0.12).toFixed(3) : lv0 < .14 ? +(0.20 + rnd() * 0.08).toFixed(3) : +(0.28 + rnd() * 0.16).toFixed(3))
          : (d0 === "york" ? +(0.06 + rnd() * 0.09).toFixed(3) : d0 === "bounce" ? +(0.80 + rnd() * 0.13).toFixed(3) : d0 === "slow" ? +(0.40 + rnd() * 0.16).toFixed(3)
            : lv0 < (swingy ? .30 : .12) ? +(0.24 + rnd() * 0.10).toFixed(3) : lv0 > .76 ? +(0.54 + rnd() * (ars.includes("B") ? 0.16 : 0.09)).toFixed(3) /* v374: no bouncer in his kit: stays back of a length */ : +(0.36 + rnd() * 0.20).toFixed(3)); /* v298: a quarter of 'good' balls are banged into the pitch back of a length */
        if (!sp && d0 === "wide" && inn.B >= TB(m, inn) * .8) ay = +(0.07 + rnd() * 0.08).toFixed(3); /* death: the wide yorker */
        if (!sp && (d0 === "york" || (d0 === "wide" && ay < 0.16)) && rnd() < clamp(0.16 - (bowlSkill(inn.bow) - 80) * 0.006, 0.05, 0.22)) ay = rnd() < .45 ? +(0.01 + rnd() * 0.02).toFixed(3) : +(0.19 + rnd() * 0.08).toFixed(3); /* nobody nails every yorker: some become full tosses or half-volleys */
        if (!m.nets && inn.st != null && d0 !== "wide" && rnd() < .3) { /* v370: the bowler goes after the batter's learnt weak spot (more often the surer the memory) */
          const wk = mindWeak(inn.st, sp);
          if (wk && rnd() < .35 + wk.c * .5) {
            ay = +(wk.ay + (rnd() - .5) * .06).toFixed(3); ax = +(wk.ax + (rnd() - .5) * .08).toFixed(3);
            if (!sp) { d0 = wk.z[1] === "y" ? "york" : wk.z[1] === "s" ? "bounce" : "good"; vt = "pace"; if (d0 === "bounce") sw = "seam"; }
            m.ch.bowl = d0; m.ch.line = ax > .12 ? "off" : ax < -.12 ? "leg" : "st";
            if (!inn.tgtSaid || inn.tgtSaid[inn.st + "_" + inn.bow] == null) { (inn.tgtSaid = inn.tgtSaid || {})[inn.st + "_" + inn.bow] = 1; say(m, `🧠 ${nm(inn.bow)} goes after ${nm(inn.st)}'s weak spot: the ${wk.lab}.`, "info"); }
          }
        }
        { // v519: tighter execution scatter (~35% less spray) so skilled AI bowlers hit channels & lengths reliably
          const g = () => (rnd() + rnd() + rnd() - 1.5) / .5, sg = clamp(0.014 + (92 - bowlSkill(inn.bow)) * 0.0014 + (1 - energy(inn, inn.bow)) * 0.02, 0.010, 0.045);
          ax = +clamp(ax + g() * sg, -0.45, 0.72).toFixed(3); ay = +clamp(ay + g() * sg * .75, sp ? 0.08 : (vt === "slow" || vt === "offc" || vt === "legc" || !ars.includes("Y") ? 0.20 : 0.04), sp ? 0.56 : (!ars.includes("B") ? 0.64 : 0.96)).toFixed(3);
        }
        if (m.nets && m.nets.mode === "bat" && !sp && ["york", "short", "swing", "death"].includes(m.nets.drill)) { /* nets drill: the net bowler feeds you the ball you're practising */
          const D = m.nets.drill, k0 = rnd();
          if (D === "york") { d0 = "york"; vt = "pace"; sw = "seam"; ay = k0 < .12 ? +(0.01 + rnd() * 0.02).toFixed(3) : +(0.05 + rnd() * 0.10).toFixed(3); ax = +(k0 < .7 ? 0.0 + rnd() * 0.2 : -0.10 + rnd() * 0.10).toFixed(3); }
          else if (D === "short") { d0 = "bounce"; vt = "pace"; sw = "seam"; ay = +(k0 < .55 ? 0.60 + rnd() * 0.18 : 0.80 + rnd() * 0.12).toFixed(3); ax = +(-0.10 + rnd() * 0.45).toFixed(3); }
          else if (D === "swing") { d0 = "good"; vt = "pace"; sw = rnd() < .5 ? "out" : "in"; ay = +(0.22 + rnd() * 0.22).toFixed(3); ax = +(0.04 + rnd() * 0.30).toFixed(3); }
          else { if (k0 < .35) { d0 = "york"; vt = "pace"; sw = "seam"; ay = +(0.05 + rnd() * 0.09).toFixed(3); ax = +(rnd() * 0.15).toFixed(3); } else if (k0 < .6) { d0 = "slow"; vt = "slow"; sw = "seam"; ay = +(0.30 + rnd() * 0.25).toFixed(3); ax = +(0.05 + rnd() * 0.30).toFixed(3); } else if (k0 < .8) { d0 = "wide"; vt = "pace"; sw = "seam"; ay = +(0.07 + rnd() * 0.08).toFixed(3); ax = +(0.42 + rnd() * 0.06).toFixed(3); } else { d0 = "bounce"; vt = "pace"; sw = "seam"; ay = +(0.78 + rnd() * 0.12).toFixed(3); ax = +(rnd() * 0.2).toFixed(3); } }
          m.ch.bowl = d0; m.ch.line = ax > 0.12 ? "off" : ax < -0.12 ? "leg" : "st";
        }
      }
      /* v401 Setup & Trap Bowling: after 2 balls in the same zone/line, switch to a surprise strike ball (yorker/bouncer/googly/slower) */
      if (m.tac && tryN === 0) {
        const spH2 = (inn.spotHist && inn.spotHist[inn.bow]) || [];
        const b1 = spH2[spH2.length - 1], b2 = spH2[spH2.length - 2];
        if (b1 && b2 && Math.abs(b1.ax - b2.ax) < 0.22 && Math.abs(b1.ay - b2.ay) < 0.18 && Math.abs(ax - b1.ax) < 0.22 && Math.abs(ay - b1.ay) < 0.18) {
          const sp = isSpin(inn.bow), ars = arsenal(inn.bow);
          if (sp) {
            d0 = d0 === "googly" ? "arm" : "googly"; vt = d0 === "googly" ? (ars.includes("K") ? "carrom" : "googly") : "arm";
            sw = vt === "carrom" ? "turnAway" : d0 === "arm" ? "arm" : "turnIn";
            ay = +(d0 === "arm" ? 0.24 : 0.34).toFixed(3); ax = +(b1.ax > 0.10 ? -0.04 : 0.24).toFixed(3);
          } else {
            const trapBnc = ars.includes("B") && (inn.bc || 0) < 2 && rnd() < 0.45;
            d0 = trapBnc ? "bounce" : (ars.includes("Y") && rnd() < 0.55 ? "york" : "slow");
            vt = d0 === "slow" ? "slow" : "pace";
            sw = d0 === "york" && ars.includes("I") ? "in" : "seam";
            ay = +(d0 === "bounce" ? 0.82 : d0 === "york" ? 0.08 : 0.46).toFixed(3);
            ax = +(d0 === "york" ? 0.04 : (b1.ax > 0.12 ? -0.06 : 0.26)).toFixed(3);
          }
          m.ch.bowl = d0; m.ch.line = ax > 0.12 ? "off" : ax < -0.12 ? "leg" : "st";
        }
      }
      if (!m.tac || !spamRiskOf(inn, inn.bow, ax, ay, vt || d0, d0)) break;
      }
      if (m.tac && spamRiskOf(inn, inn.bow, ax, ay, vt || d0, d0)) {
        const spF = isSpin(inn.bow), arsF = arsenal(inn.bow);
        const lastF = inn.spotHist && inn.spotHist[inn.bow] && inn.spotHist[inn.bow][inn.spotHist[inn.bow].length - 1];
        if (lastF) {
          ax = +(lastF.ax > 0.10 ? clamp(lastF.ax - 0.28, -0.26, 0.08) : clamp(lastF.ax + 0.28, 0.16, 0.42)).toFixed(3);
          const minAy = spF ? 0.12 : (!arsF.includes("Y") ? 0.22 : 0.08);
          const maxAy = spF ? 0.52 : (!arsF.includes("B") ? 0.62 : 0.84);
          ay = +(lastF.ay > (minAy + maxAy) / 2 ? clamp(lastF.ay - 0.22, minAy, maxAy) : clamp(lastF.ay + 0.22, minAy, maxAy)).toFixed(3);
          m.ch.line = ax > 0.12 ? "off" : ax < -0.12 ? "leg" : "st";
        }
      }
      if (m.tac) {
        if (!isSpin(inn.bow) && vt === "pace" && !(m.nets && m.nets.mode)) { /* v604: the ball is what its length says: a "yorker" that lands short is a good ball or a bouncer */
          const was = m.ch.bowl; if (was === "york" && ay > .24) m.ch.bowl = ay >= .66 ? "bounce" : "good"; else if (was === "bounce" && ay < .5) m.ch.bowl = ay < .16 ? "york" : "good"; else if (was === "good" && ay < .13) m.ch.bowl = "york";
        }
        m.ch.vtype = vt; m.ch.uiDel = vt; m.ch.sw = sw; m.ch.ax = ax; m.ch.ay = ay;
        m.dl = now + (m.bs || 60) * 1000; // 1-minute timer starts now for the batter!
        m.ch.bAt = now;
        m.at = now;
      }
      m.ch.autoBowl = online(inn.bowl); ch = true;
    }
    if (m.ch.bat && m.ch.bowl) { resolveBall(m, now); return true; }
    return ch || didStep;
  }
  const side = sideFor(m);
  if (m.tossHold) { if (now < m.tossHold) return didStep; askXi(m, now); return true; }
  if (!m.fast && !online(side) && (m.need === "dec" || m.need === "call") && now < m.at + (m.need === "dec" ? 10500 : 4000)) return didStep; /* v596: the coin lands before a computer captain speaks */
  if (m.need === "hit" && m.dv) { // let everyone watch the ball come down before a computer batter plays it
    const due = m.at + (m.dv.pre || SK_PRE) + m.dv.T * 1000 * .8;
    if ((!online(side) && now >= due) || now >= m.dl) { const a = aiHit(m, cur(m)); if (online(side)) a.auto = true; submit(m, side, "hit", a, now); return true; }
    return didStep;
  }
  if (m.need === "bowl" && !online(side)) { const bt = cur(m).bat, w = online(bt) ? (m.br ? 300 : 800) : 900; if (now < m.at + w / (m.sp || 1)) return didStep; } // a human batter gets time to take guard and aim
  if (side && !online(side) && batImpWait(m, now, online)) return didStep;
  if (side && (!online(side) || (m.dl > 0 && now >= m.dl))) {
    submit(m, side, m.need, auto(m, !online(side)), now);
    if (hasHuman && m.need === "ball") {
      const inn2 = cur(m);
      if (inn2 && !m.ch.bowl && !online(inn2.bowl)) step(m, now, online);
    }
    return true;
  }
  return didStep;
}

/* ---------- tournament ---------- */
function roundRobin(ts) {
  const t = ts.slice(); if (t.length % 2) t.push(null);
  const n = t.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) { const a = t[i], b = t[n - 1 - i]; if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]); }
    rounds.push(pairs); t.splice(1, 0, t.pop());
  }
  return fairHomes(ts, rounds);
}
/* v606: everybody gets the same number of home matches (or one more). Before, two teams of ten had 6 and the others 4. The first name of a pair plays at home. */
function fairHomes(ts, rounds) {
  const h = {}, last = {}; ts.forEach(k => { h[k] = 0; last[k] = 0; });
  for (const rd of rounds) for (const p of rd) {
    const [a, b] = p;
    if (h[b] < h[a] || (h[b] === h[a] && last[b] < last[a])) { p[0] = b; p[1] = a; }
    h[p[0]]++; last[p[0]] = Math.max(1, last[p[0]] + 1); last[p[1]] = Math.min(-1, last[p[1]] - 1);
  }
  const all = rounds.flat(), at = (x, y) => all.find(p => p[0] === x && p[1] === y), flip = p => { p.reverse(); };
  for (let g = 0; g < 60; g++) {
    const s = ts.slice().sort((x, y) => h[y] - h[x]), hi = s[0], lo = s[s.length - 1]; if (h[hi] - h[lo] < 2) break;
    const d = at(hi, lo); if (d) flip(d); else { const c = ts.find(k => at(hi, k) && at(k, lo)); if (!c) break; flip(at(hi, c)); flip(at(c, lo)); }
    h[hi]--; h[lo]++;
  }
  return rounds;
}
function createTour(s, ov, bs, now, mode, tac, lg, nf, bth, fs, legs, gate) {
  if ((tac || mode === "skill") && ![10, 15, 20, 30, 45, 60].includes(bs)) bs = 20; // Pro tactics & Skill: chosen time for the bowler, then the same for the batter
  const fsVal = [10, 15, 20, 30, 45, 60, 90].includes(Number(fs)) ? Number(fs) : 30;
  const teams = Object.keys(s.teams).filter(k => s.teams[k].sq.length);
  lg = teams.length === 2 && Number.isInteger(lg) && lg >= 1 && lg <= 15 ? lg : 0; // two players only: how many matches to play before the final
  const rrBase = teams.length > 2 ? roundRobin(teams) : [];
  // v475: Host-selectable 1 or 2 matches against each opponent (defaults to 2 for 3-team friend tournaments, 1 for 4+ teams)
  const rrLegs = (Number(legs) === 1 || Number(legs) === 2) ? Number(legs) : (teams.length === 3 ? 2 : 1);
  const tourRounds = teams.length > 2
    ? (rrLegs === 2 ? rrBase.concat(rrBase.map(rd => rd.map(([a, b]) => [b, a]))) : rrBase)
    : lg ? Array.from({ length: lg }, (_, i) => [i % 2 ? [teams[1], teams[0]] : [teams[0], teams[1]]]) : [];
  const t = { created: now, mode: ["auto", "skill"].includes(mode) ? mode : "play", ov, bs, fs: fsVal, teams, rounds: tourRounds, ri: 0, stage: teams.length > 2 || lg ? "league" : "final", nf: lg && nf ? 1 : 0, ms: [], res: [], ps: {}, wait: 0, champ: null, mid: 0, tac: tac ? 1 : 0 };
  if (bth) t.bth = bth;
  /* v557: the season opens with the schedule; round 1 starts only when every human team taps Ready */
  if (Array.isArray(gate) && gate.length && t.mode !== "auto") { t.gate0 = 1; t.need = gate.join(","); t.rdy = {}; }
  else startRound(t, s, now);
  return t;
}
function startRound(t, s, now) {
  const pairs = t.stage === "final" ? [t.fin || [t.teams[0], t.teams[1]]] : t.rounds[t.ri];
  t.inj = t.inj || {}; t.form = t.form || {}; t.tired = t.tired || {};
  const fit = k => { const T = s.teams[k], inj = i => (t.inj[i] || 0) > 0, sq = T.sq.filter(i => !inj(i)); let xi = teamXI(T);
    if (xi.some(inj)) { xi = xi.filter(i => !inj(i)); xi = fixXI(xi, sq); } return { xi, sq }; }; // injured players sit out; the best fit from the bench comes in
  t.ms = pairs.map(([a, b]) => { const A = fit(a), B = fit(b), m = Object.assign(createMatch(++t.mid, a, b, t.ov, t.bs, A.xi, B.xi, now, t.stage === "final" ? (t.teams.length > 2 ? "Final" : "Match") : `Round ${t.ri + 1}`, A.sq, B.sq, t.mode === "auto", t.mode === "skill", { [a]: s.teams[a].imp, [b]: s.teams[b].imp }), { lvl: s.ailvl || "normal", tac: t.tac ? 1 : 0, fs: t.fs || 30, h2h: (t.h2h = t.h2h || {}) });
    if (t.bth) m.bth = t.bth;
    if (m.pitch) {
      for (const [tk, side] of [[a, 0], [b, 1]]) {
        const T0 = s.teams[tk];
        if (T0 && T0.ai && (!T0.xi || !T0.xi.length)) {
          const sq0 = side === 0 ? A.sq : B.sq;
          const pxi = battingOrder(bestXI(sq0, m.pitch));
          if (pxi.length === 11) { m.xi[tk] = pxi.slice(); m.bench[tk] = sq0.filter(i => !pxi.includes(i)); if (side === 0) A.xi = pxi; else B.xi = pxi; }
        }
      }
    }
    m.aiT = { [a]: !!(s.teams[a] && s.teams[a].ai), [b]: !!(s.teams[b] && s.teams[b].ai) };
    if (!isKO(m.label) && m.venue && m.venue.k === a) { m.pc = { by: a, opts: pitchOpts(m) }; if (m.aiT[a] || (s.teams[a] && s.teams[a].auto) || t.mode === "auto") aiChoosePitch(m); else { m.dl = now + 25000; const pc0 = Array.isArray(m.com) && m.com.find(c => c && String(c.t || "").includes("Pitch report:")); if (pc0) pc0.t = `🏟️ ${m.venue.n}, ${m.venue.c}. Home captain (${a}) is inspecting the surface before the toss.`; } } /* v405 home pitch choice */ /* which sides are the computer: person-v-person matches are untouched by the AI settings */
    m.look = s.ailvl === "legend" && process.env.AI_LOOK_ON === "1"; /* look-ahead is off unless AI_LOOK_ON=1: in my tests it did not make the AI win more */
    { const fm = {}; for (const k of [a, b]) { let L = 0, W = 0; for (let q = t.res.length - 1; q >= 0; q--) { const x = t.res[q]; if (x.a !== k && x.b !== k) continue; if (x.w === k) { if (L) break; W++; } else if (x.w === "tie") break; else { if (W) break; L++; } } fm[k] = { L, W }; } m.tfm = fm; }
    t.rDelta = t.rDelta || {}; t.fbw = t.fbw || {};
    m.lv = {};
    for (const i of A.sq.concat(B.sq)) m.lv[i] = liveFor(t, i);
    const out = [a, b].flatMap(k => s.teams[k].sq.filter(i => (t.inj[i] || 0) > 0).map(i => `🚑 ${nm(i)} (${k}) is injured and misses this match.`)), tired = A.xi.concat(B.xi).filter(i => t.tired[i]).map(i => `😮‍💨 ${nm(i)} is tired after a heavy workload — less sharp with the ball.`);
    const hot = A.xi.concat(B.xi).filter(i => (t.form[i] || 0) >= .5).map(i => `🔥 ${nm(i)} is in great form.`);
    out.concat(tired, hot).reverse().forEach(x => say(m, x, "info")); return m; });
  for (const k of t.teams) for (const i of s.teams[k].sq) if ((t.inj[i] || 0) > 0) t.inj[i]--; // one match out per injury
  t.wait = 0;
}
function table(t) {
  const row = {}; t.teams.forEach(k => row[k] = { k, p: 0, w: 0, l: 0, t: 0, pts: 0, rf: 0, bf: 0, ra: 0, ba: 0 });
  t.res.filter(r => r.stage === "league").forEach(r => {
    const A = row[r.a], B = row[r.b], full = r.ov * 6;
    A.p++; B.p++;
    if (r.w === "tie") { A.t++; B.t++; A.pts++; B.pts++; } else { row[r.w].w++; row[r.w].pts += 2; row[r.w === r.a ? r.b : r.a].l++; }
    const dA = r.dls && r.dls.k === r.a, dB = r.dls && r.dls.k === r.b; /* v602: after rain the side that batted first counts with the DLS par score in the shorter overs */
    const bA = dA || r.sa.all ? full : r.sa.b, bB = dB || r.sb.all ? full : r.sb.b, rA = dA ? r.dls.r : r.sa.r, rB = dB ? r.dls.r : r.sb.r;
    A.rf += rA; A.bf += bA; A.ra += rB; A.ba += bB; B.rf += rB; B.bf += bB; B.ra += rA; B.ba += bA;
  });
  const out = Object.values(row);
  out.forEach(x => x.nrr = x.bf && x.ba ? +(x.rf / (x.bf / 6) - x.ra / (x.ba / 6)).toFixed(3) : 0);
  return out.sort((x, y) => y.pts - x.pts || y.nrr - x.nrr || y.w - x.w);
}
function recordMatch(t, m) {
  const sc = k => { const I = m.inn.find(x => x && x.bat === k) || { R: 0, W: 0, B: 0, xi: [1] }; return { r: I.R, w: I.W, b: I.B, all: I.W >= Math.max(1, I.xi.length - 1) }; };
  const main = m.inn.filter(I => I && !I.so), bats = [], bowls = [];
  t.ps = t.ps || {};
  main.forEach(I => {
    for (const k in I.bt) { const B = I.bt[k], i = +k, p = t.ps[i] = t.ps[i] || { t: I.bat, r: 0, b: 0, f: 0, s: 0, hs: 0, inn: 0, w: 0, bb: 0, rc: 0, best: [0, 0] };
      p.r += B.r; p.b += B.b; p.f += B.f; p.s += B.s; p.inn++; p.hs = Math.max(p.hs, B.r); bats.push([i, B.r, B.b, I.bat, B.out ? 0 : 1]); }
    for (const k in I.bw) { const W = I.bw[k], i = +k, p = t.ps[i] = t.ps[i] || { t: I.bowl, r: 0, b: 0, f: 0, s: 0, hs: 0, inn: 0, w: 0, bb: 0, rc: 0, best: [0, 0] };
      p.w += W.w; p.bb += W.b; p.rc += W.r; if (W.w > p.best[0] || (W.w === p.best[0] && W.r < p.best[1]) || (p.best[0] === 0 && p.best[1] === 0)) p.best = [W.w, W.r]; bowls.push([i, W.w, W.r, W.b, I.bowl]); }
  });
  const tb = bats.sort((x, y) => y[1] - x[1] || x[2] - y[2]).slice(0, 3), tw = bowls.sort((x, y) => y[1] - x[1] || x[2] - y[2]).slice(0, 3);
  const card = m.inn.filter(Boolean).map(I => ({ bat: I.bat, bowl: I.bowl, R: I.R, W: I.W, B: I.B, ex: I.ex, so: !!I.so, fow: I.fow, bt: I.bt, bw: I.bw, audit: I.audit }));
  t.form = t.form || {}; t.rDelta = t.rDelta || {}; t.tired = t.tired || {}; t.inj = t.inj || {}; t.wl = t.wl || {}; t.news = [];
  const played = new Set(), touch = {}, batImp = {}, bowlImp = {};
  const ovScale = Math.max(1, (m.ov || 5) / 5); // normalize benchmarks for 2, 5, 10, or 20 over matches
  const parRuns = Math.min(18, 7.5 * Math.sqrt(ovScale));
  // Every score is judged against the running average for this format (PERF_MU), so an ordinary day moves nobody and bowlers / batters do not drift apart.
  const ob = (m.ov || 5) <= 3 ? 0 : (m.ov || 5) <= 5 ? 1 : (m.ov || 5) <= 10 ? 2 : 3, PM = PERF_MU[ob], mu0 = [PM.b, PM.w];
  const pmAdd = (k, x) => { const n = k ? PM.nw : PM.nb, r = 1 / Math.min(4000, n + 1); if (k) { PM.w += (x - PM.w) * r; PM.nw = n + 1; } else { PM.b += (x - PM.b) * r; PM.nb = n + 1; } PERF_MU_DIRTY = true; };
  const lines = {}, lineOf = (i, team, vs) => lines[i] || (lines[i] = { i, t: team, vs, ov: m.ov || 5, d: Date.now(), h: m.aiT && m.aiT[m.a] && m.aiT[m.b] ? 0 : 1 });
  // this match's own scoring rate: a bowler is judged against how everyone else bowled TODAY (a 12-an-over game among friends no longer makes every bowler 'out of form')
  let mR = 0, mB = 0; main.forEach(I => { for (const k in I.bw) { mR += I.bw[k].r; mB += I.bw[k].b; } });
  const matchEc = mB >= 12 ? mR / mB * 6 : 8.8, minBowlB = (m.ov || 5) >= 10 ? 12 : 6; // a full 2 overs (1 in short games) before a spell counts
  main.forEach(I => {
    for (const k in I.bt) {
      const B = I.bt[k], i = +k; played.add(i);
      if (B.b > 0 || B.out) lineOf(i, I.bat, I.bowl).bat = [B.r, B.b, B.out ? 1 : 0, B.f || 0, B.s || 0];
      if (B.b >= 3 || B.out || B.r >= 8) {
        const sr = B.b ? B.r / B.b * 100 : 120;
        const raw = clamp((B.r - parRuns) / (13 * Math.sqrt(ovScale)) + (B.b >= 3 ? (sr - 124) / 130 : 0) + (B.out && B.r < 4 ? -0.25 : !B.out && B.r >= 12 ? 0.30 : 0), -1.0, 1.40);
        const isBatR = P[i] && P[i][1] !== "BOWL"; // batters are compared with other batters (the tail's low scores used to make every batter look 'in form')
        const base = isBatR ? (PM.nbb > 200 ? PM.bb : mu0[0] + .12) : mu0[0];
        const bPerf = clamp(raw - base, -1.2, 1.4); pmAdd(0, raw);
        if (isBatR) { PM.nbb = (PM.nbb || 0) + 1; PM.bb = PM.bb == null ? raw : PM.bb + (raw - PM.bb) / Math.min(4000, PM.nbb); }
        touch[i] = (touch[i] || 0) + bPerf;
        batImp[i] = (batImp[i] || 0) + bPerf;
      }
    }
    for (const k in I.bw) {
      const W = I.bw[k], i = +k; played.add(i);
      if (W.b > 0) lineOf(i, I.bowl, I.bat).bowl = [W.w, W.r, W.b];
      if (W.b >= minBowlB) {
        const ec = W.r / W.b * 6;
        const raw = clamp(W.w * 0.52 - (ec - 8.8) * 0.14 + (W.b >= 6 && W.r <= 5 ? 0.35 : 0), -1.1, 1.35); pmAdd(1, raw);
        const rawRel = clamp(W.w * 0.52 - (ec - matchEc) * 0.14 + (W.b >= 6 && W.r <= 5 ? 0.35 : 0), -1.1, 1.35);
        const wPerf = clamp(rawRel - mu0[1], -1.2, 1.4) * Math.min(1, W.b / 18); // a short spell moves form less than a full one
        touch[i] = (touch[i] || 0) + wPerf;
        bowlImp[i] = (bowlImp[i] || 0) + wPerf;
      }
    }
  });
  for (const k in lines) { const L = lines[k]; L.imp = +((batImp[k] || 0) + (bowlImp[k] || 0)).toFixed(2); PERF_NEW.push(L); } if (PERF_NEW.length > 6000) PERF_NEW.splice(0, PERF_NEW.length - 6000);
  for (const k in t.wl) if (!played.has(+k) && [m.a, m.b].some(x => (m.bench[x] || []).includes(+k) || (m.xi[x] || []).includes(+k))) { t.wl[k] = +(t.wl[k] * .4).toFixed(2); t.tired[k] = false; } // rested: recovers
  t.fbw = t.fbw || {};
  for (const i of played) {
    const f = t.form[i] || 0;
    t.form[i] = +(touch[i] != null ? clamp(f * .45 + touch[i] * .62, -1, 1) : f * .75).toFixed(2); // overall touch (shown as the hot / cold badge)
    // batting form and bowling form are separate: wickets do not make a bowler bat better, a duck does not make a batter bowl worse
    const fb = t.fbw[i] || [0, 0];
    // form is the last 3-4 matches, not the last one: one bad game nudges, a run of them makes a player cold
    t.fbw[i] = [+(batImp[i] != null ? clamp(fb[0] * .68 + batImp[i] * .36, -1, 1) : fb[0] * .8).toFixed(2), +(bowlImp[i] != null ? clamp(fb[1] * .68 + bowlImp[i] * .36, -1, 1) : fb[1] * .8).toFixed(2)];
    if (!t.fh) t.fh = {}; { const fh = t.fh[i] || (t.fh[i] = []); if (lines[i]) { fh.push([lines[i].bat || null, lines[i].bowl || null]); if (fh.length > 3) fh.shift(); } } // shown on the badge: why he is hot / cold
    { const rl = P[i] && P[i][1], fb2 = t.fbw[i]; t.form[i] = rl === "BOWL" ? fb2[1] : rl === "AR" ? +((fb2[0] + fb2[1]) / 2).toFixed(2) : fb2[0]; } // the hot / cold badge shows a player's OWN job: a bowler is judged on his bowling, not on a tail-end duck
    // Tournament rating & Career Evolution:
    // Legends (P[i][4] === "L"): Legacy ratings are locked! Only short-term match form fluctuates.
    // Young generation (P[i][3] <= 83): High development ceiling (up to +5 career rating growth).
    // Prime stars: Stable (capped to +2 / -2).
    const b0 = baseBatSkill(i), w0 = baseBowlSkill(i);
    const legend = isLegend(i);
    const young = isYoung(i);
    const curRD = t.rDelta[i] || [0, 0];
    const before = liveFor(t, i);

    if (legend) {
      curRD[0] = 0;
      curRD[1] = 0;
      t.rDelta[i] = curRD;
    } else {
      const cap = potentialCap(i);
      const maxUpB = Math.max(0, Math.min(young ? 5 : 2, cap - b0));
      const maxUpW = Math.max(0, Math.min(young ? 5 : 2, cap - w0));
      const accel = young ? 1.25 : 0.75;
      if (batImp[i] != null) curRD[0] = +clamp(curRD[0] * 0.82 + batImp[i] * (batImp[i] > 0 ? accel : 0.65), -2, maxUpB).toFixed(1);
      if (bowlImp[i] != null) curRD[1] = +clamp(curRD[1] * 0.82 + bowlImp[i] * (bowlImp[i] > 0 ? accel : 0.65), -2, maxUpW).toFixed(1);
      t.rDelta[i] = curRD;

      // Career evolution (20-over matches only, saved with player stats / brain): short games are too noisy to move a player's career rating
      const prevEvo = PL_EVO[i] || { bD: 0, wD: 0, m: 0 };
      if ((m.ov || 0) >= 20) {
      const isVsElite = !!(m.isShowcaseElite && young);
      const stGames = (STATS[P[i][0]] && STATS[P[i][0]][0]) || 0;
      const isVet = !legend && !young && P[i][3] <= 84 && stGames >= 85;
      const bIn = batImp[i] || 0, wIn = bowlImp[i] || 0;
      const breakout = young && (bIn >= 0.82 || wIn >= 0.82) ? 1.38 : 1.0; // U-23 breakout multiplier on dominant performances
      const evoGain = (young ? (isVsElite ? 0.56 : 0.44) : 0.20) * breakout;
      const vetDrag = isVet ? -0.06 : 0; // natural age-curve regression for 35+ veterans unless offset by conditioning drills
      const bEff = (young ? (bIn > 0 ? bIn * evoGain : bIn * (isVsElite ? 0.08 : 0.16)) : bIn * evoGain) + vetDrag;
      const wEff = (young ? (wIn > 0 ? wIn * evoGain : wIn * (isVsElite ? 0.08 : 0.16)) : wIn * evoGain) + vetDrag;
      const decay = young ? 0.975 : 0.92;
      const curSk = devSkills(i);
      if (bIn > 0.25) { curSk.power_hitting = +Math.min(5, (curSk.power_hitting || 0) + bIn * 0.25).toFixed(2); curSk.strike_rotation = +Math.min(5, (curSk.strike_rotation || 0) + bIn * 0.22).toFixed(2); }
      if (wIn > 0.25) { curSk.yorker_accuracy = +Math.min(5, (curSk.yorker_accuracy || 0) + wIn * 0.25).toFixed(2); curSk.swing_seam = +Math.min(5, (curSk.swing_seam || 0) + wIn * 0.22).toFixed(2); }
      PL_EVO[i] = {
        bD: +clamp((prevEvo.bD || 0) * decay + bEff, young ? -1 : -2.5, maxUpB).toFixed(2),
        wD: +clamp((prevEvo.wD || 0) * decay + wEff, young ? -1 : -2.5, maxUpW).toFixed(2),
        m: (prevEvo.m || 0) + 1,
        skills: curSk
      };
      PL_EVO_NEW[i] = PL_EVO[i];
      }

      if ((m.ov || 0) >= 20 && (batImp[i] >= 0.75 || bowlImp[i] >= 0.75) && (!m.isShowcase || young)) {
        const isB = (batImp[i] || 0) >= (bowlImp[i] || 0);
        const oldD = isB ? (prevEvo.bD || 0) : (prevEvo.wD || 0);
        const newD = isB ? PL_EVO[i].bD : PL_EVO[i].wD;
        const newR = Math.min(cap, Math.round((isB ? b0 : w0) + Math.max(newD, curRD[isB ? 0 : 1])));
        const gain = +(Math.max(newD - oldD, (isB ? curRD[0] : curRD[1]) * 0.5)).toFixed(1);
        if (gain >= 0.3 && newR > (isB ? b0 : w0)) {
          const tag = young ? "🌟 Young Gun" : "📈";
          t.news.push(`${tag} ${nm(i)} rises to ★${newR} (+${(newR - (isB ? b0 : w0)).toFixed(1)} ${isB ? "BAT" : "BOWL"}) after a standout display!`);
        }
      }
    }
  }
  // workload: a quick who bowled 3+ overs in two matches running is tired; heavy work also risks injury
  const teamOf = i => m.xi[m.a].includes(i) ? m.a : m.b, hurt = {};
  for (const i of played) { const q = Math.max(1, Math.ceil(m.ov / 5)), ovs = main.reduce((a, I) => a + (I.bw[i] ? I.bw[i].b / 6 : 0), 0) / q * 4, pace = isBowler(i) && !isSpin(i), heavy = ovs >= 3; // overs scaled to a 4-over quota
    t.wl[i] = +((t.wl[i] || 0) * .6 + (pace ? ovs : 0)).toFixed(2); t.tired[i] = !!(pace && t.wl[i] >= 7.8 && rnd() < .45); // three full spells in a row wear a quick down
    const k = teamOf(i), risk = pace && heavy ? (t.tired[i] ? .07 : .03) : .006;
    if (!m.isShowcase && !hurt[k] && !t.inj[i] && rnd() < risk) { hurt[k] = 1; t.inj[i] = 1; t.news.push(`🚑 ${nm(i)} (${k}) picked up a niggle and will miss the next match.`); } }
  if (!m.isShowcase) { try { coachTrain(t, m, batImp, bowlImp); } catch (e) { /* the coach never blocks a match */ } }
  t.res.push({ id: m.id, stage: t.stage, a: m.a, b: m.b, ov: m.ov, w: m.res.w, txt: m.res.txt, pom: m.res.pom, so: !!m.res.so, dls: m.rain ? { r: m.rain.tgt - 1, k: m.inn[0].bat } : undefined, sa: sc(m.a), sb: sc(m.b), tb, tw, imp: m.imp, card });
}

/* v293 AI COACH: every team (people's and the computer's) has the same AI coach. After each match he looks after his squad:
   tired quicks get recovery, players who struggled and youngsters get a focused nets session. Gains belong to THIS tournament only
   (nothing spills into other rooms), grow slowly (+0.18, youngsters +0.30 a session) and stop at +1.5 rating per skill. */
const COACH_CAP = 1.5;
const COACH_LBL = { power_hitting: "power-hitting nets", strike_rotation: "strike-rotation drills", spin_reading: "batting vs spin", yorker_accuracy: "yorker practice", slower_ball: "slower balls & cutters", swing_seam: "new-ball swing", rest: "recovery & ice bath" };
const COACH_PHIL = {
  CSK:  { style: "Spin-Choke & Recovery", restMul: 1.25, youngMul: 0.95, spinPrep: 1.25, deathPrep: 1.15 },
  MI:   { style: "Pace & Death Power",    restMul: 1.10, youngMul: 1.15, spinPrep: 1.00, deathPrep: 1.30 },
  RCB:  { style: "Power & Yorker Prep",   restMul: 1.05, youngMul: 1.05, spinPrep: 1.10, deathPrep: 1.25 },
  KKR:  { style: "Mystery Spin & Intent", restMul: 1.00, youngMul: 1.15, spinPrep: 1.35, deathPrep: 1.10 },
  SRH:  { style: "Powerplay Blitz",       restMul: 1.05, youngMul: 1.10, spinPrep: 1.05, deathPrep: 1.20 },
  RR:   { style: "Youth & Spin Craft",    restMul: 1.00, youngMul: 1.35, spinPrep: 1.25, deathPrep: 1.05 },
  DC:   { style: "Young Core & Pace",     restMul: 1.05, youngMul: 1.30, spinPrep: 1.10, deathPrep: 1.15 },
  PBKS: { style: "Six-Hitting & Swing",   restMul: 1.00, youngMul: 1.20, spinPrep: 1.05, deathPrep: 1.20 },
  GT:   { style: "Clinical Chase & Seam", restMul: 1.15, youngMul: 1.10, spinPrep: 1.20, deathPrep: 1.20 },
  LSG:  { style: "Total Defense & Spin",  restMul: 1.10, youngMul: 1.15, spinPrep: 1.25, deathPrep: 1.10 }
};
function nextOpponentOf(t, team) {
  if (!t || !Array.isArray(t.rounds)) return null;
  const nr = t.rounds[(t.ri || 0) + 1];
  if (!Array.isArray(nr)) return null;
  for (const pair of nr) {
    if (Array.isArray(pair) && (pair[0] === team || pair[1] === team)) return pair[0] === team ? pair[1] : pair[0];
  }
  return null;
}
function coachTrain(t, m, batImp, bowlImp) {
  t.coach = t.coach || { g: {}, log: {}, phil: {}, debrief: {}, n: 0 }; t.coach.n++;
  for (const team of [m.a, m.b]) {
    const phil = COACH_PHIL[team] || { style: "Balanced", restMul: 1.0, youngMul: 1.0, spinPrep: 1.0, deathPrep: 1.0 };
    t.coach.phil[team] = phil.style;
    const nextOpp = nextOpponentOf(t, team);
    const oppSpinHeavy = nextOpp && ["CSK", "KKR", "RR", "LSG", "GT"].includes(nextOpp);
    const oppPowerHeavy = nextOpp && ["SRH", "MI", "RCB", "PBKS"].includes(nextOpp);
    const sq = [...new Set([...(m.xi[team] || []), ...((m.bench && m.bench[team]) || [])])].filter(i => P[i]);
    const need = i => {
      const b = batImp[i], w = bowlImp[i];
      const slump = ((b != null && b < 0 ? -b : 0) + (w != null && w < 0 ? -w : 0)) * 1.10;
      const youngBoost = (isYoung(i) ? 0.42 : 0) * phil.youngMul;
      const tiredBoost = (t.tired && t.tired[i] ? 2.15 : 0) * phil.restMul;
      const oppBoost = (oppSpinHeavy && P[i][1] !== "BOWL" ? 0.22 * phil.spinPrep : 0) + (oppPowerHeavy && (P[i][1] === "BOWL" || P[i][1] === "AR") ? 0.22 * phil.deathPrep : 0);
      return slump + youngBoost + tiredBoost + oppBoost + (b == null && w == null ? .15 : 0) + rnd() * .08;
    };
    const pick = sq.filter(i => !isLegend(i)).map(i => [i, need(i)]).sort((x, y) => y[1] - x[1]).slice(0, 4).map(x => x[0]);
    const plan = [];
    for (const i of pick) {
      if (t.tired && t.tired[i]) {
        if (t.tired) delete t.tired[i]; /* Coach recovery session clears fatigue faster */
        plan.push({ i, d: "rest", txt: COACH_LBL.rest + (nextOpp ? ` (fresh vs ${nextOpp})` : "") });
        continue;
      }
      const role = P[i][1], sp = isSpin(i), b = batImp[i], w = bowlImp[i];
      const bowlFirst = role === "BOWL" || (role === "AR" && w != null && (b == null || w < b));
      let d;
      if (bowlFirst) {
        d = sp ? "slower_ball" : ((w != null && w < -.2) || oppPowerHeavy ? "yorker_accuracy" : "swing_seam");
      } else {
        d = ((b != null && b < -.3) || oppSpinHeavy) ? "spin_reading" : OPEN.has(nm(i)) ? "strike_rotation" : "power_hitting";
      }
      { const fz = t.coach.focus && t.coach.focus[team]; /* v557: the owner's training focus from the Coach tab */
        const FB = { power: "power_hitting", spin: "spin_reading", rotation: "strike_rotation" }, FW = { death: "yorker_accuracy", newball: "swing_seam", slower: "slower_ball" };
        if (fz && !bowlFirst && FB[fz]) d = FB[fz]; else if (fz && bowlFirst && FW[fz]) d = FW[fz]; }
      const g = t.coach.g[i] = t.coach.g[i] || [0, 0], k = bowlFirst ? 1 : 0, add = (isYoung(i) ? .30 : .18) * (k === 1 && d === "yorker_accuracy" ? Math.min(1.15, phil.deathPrep) : k === 0 && d === "spin_reading" ? Math.min(1.15, phil.spinPrep) : 1), before = g[k];
      g[k] = +Math.min(COACH_CAP, g[k] + add).toFixed(2);
      // v388: Gradual persistent 0-100 background skill mastery raised by AI Coach after every match
      try {
        const sk = devSkills(i), cur = sk[d] || 0;
        const baseStep = isYoung(i) ? 4.5 : 2.6;
        const step = cur >= 75 ? baseStep * 0.45 : baseStep;
        sk[d] = +Math.min(100, cur + step).toFixed(1);
        sk.sprint_speed = +Math.min(100, (sk.sprint_speed || 0) + 0.8).toFixed(1);
        sk.safe_hands = +Math.min(100, (sk.safe_hands || 0) + 0.7).toFixed(1);
      } catch (_) {}
      const prepTag = nextOpp && ((d === "spin_reading" && oppSpinHeavy) || (d === "yorker_accuracy" && oppPowerHeavy)) ? ` · prep vs ${nextOpp}` : "";
      plan.push({ i, d, txt: COACH_LBL[d] + prepTag, up: +(g[k] - before).toFixed(2), tot: g[k], k });
    }
    t.coach.log[team] = plan;
  }
  /* Track post-match Coach-to-Owner debrief signals on squad bottlenecks */
  try {
    t.coach.debrief = t.coach.debrief || {};
    for (const team of [m.a, m.b]) {
      const db = t.coach.debrief[team] = t.coach.debrief[team] || { matches: 0, wins: 0, deathConceded: 0, spinWkts: 0, ppWktsLost: 0 };
      db.matches++;
      if (m.res && m.res.w === team) db.wins++;
      const batI = m.inn.find(I => I && I.bat === team), bowlI = m.inn.find(I => I && I.bowl === team);
      if (batI && batI.W >= 5) db.ppWktsLost++;
      if (bowlI && bowlI.B > 0 && (bowlI.R / bowlI.B * 6) > 10.2) db.deathConceded++;
    }
  } catch (e) {}
}

/* ===================== v299 NETS: batting & bowling practice with Pro Tactics =====================
   You bat against net bowlers who bowl a drill (yorkers, short stuff, spin...), or you bowl to a net batter. Wickets don't end
   the session, nothing counts for form / ratings / the Smart AI, and every ball gets a coach's verdict. */
const NETS_DR = { mix: "match-day mix", pace: "pace only", spin: "spin only", york: "yorker drill", short: "short-ball drill", swing: "swing & seam", death: "death-overs drill", hitter: "net batter goes big every ball", watchful: "net batter plays watchfully" };
function setupNets(m, mine, cpu, cfg, now) {
  const mode = cfg && cfg.m === "bowl" ? "bowl" : "bat";
  const ok = mode === "bat" ? ["mix", "pace", "spin", "york", "short", "swing", "death"] : ["mix", "hitter", "watchful"];
  const drill = ok.includes(cfg && cfg.d) ? cfg.d : "mix", balls = [30, 60, 120].includes(Number(cfg && cfg.n)) ? Number(cfg.n) : 60;
  m.nets = { mode, drill, team: mine, balls, st: { b: 0, r: 0, w: 0, f: 0, s: 0, d: 0, good: 0, risky: 0, bad: 0 }, z: {}, tip: "", last: null };
  m.sim = true; m.ov = Math.ceil(balls / 6); m.label = "🥅 Nets";
  m.toss = { win: mine, call: "-", dec: mode === "bat" ? "bat" : "bowl" }; m.first = mode === "bat" ? mine : cpu;
  m.com = [{ t: `🥅 Nets — ${mode === "bat" ? "batting" : "bowling"} practice · ${NETS_DR[drill]} · ${balls} balls. Getting out doesn't end your session: you go again. Nothing here counts for form or ratings.`, k: "info" }];
  startInnings(m, 0, now);
}
const NZ = { Y: "yorker", F: "full ball", G: "good-length ball", S: "short ball", B: "bouncer", T: "full toss" };
const NTIP = {
  Y: "Yorker: dig it out straight back or squeeze it to leg — don't pull, cut or slog it",
  F: "Full: drive it — through cover if it's outside off, straight or through mid-on if it's on the stumps; loft it only in the slot",
  G: "Good length: get forward and play it along the ground, or leave it outside off — only go big when it's a loose one",
  S: "Short: pull or hook if it's at the body, cut if it's wide — don't drive it",
  B: "Bouncer: hook it, upper-cut it, or duck under it",
  T: "Full toss: put it away — straight or through midwicket"
};
function netsBallKey(sp, ay) { if (ay == null || !isFinite(ay)) return "G"; if (ay < 0.03) return "T"; return sp ? (ay < 0.16 ? "Y" : ay < 0.30 ? "F" : ay < 0.46 ? "G" : "S") : (ay < 0.15 ? "Y" : ay < 0.35 ? "F" : ay < 0.60 ? "G" : ay < 0.80 ? "S" : "B"); }
function netsRecord(m, inn, res, bat, bowl) {
  const N = m.nets; if (!N || !m.ch) return;
  const sp = isSpin(bowl), ay = m.ch.ay != null && isFinite(m.ch.ay) ? +m.ch.ay : null, ax = m.ch.ax != null && isFinite(m.ch.ax) ? +m.ch.ax : 0, Lk = netsBallKey(sp, ay);
  const runs = res.x ? 0 : (res.r || 0), out = !!res.w, legal = !res.x || res.x === "nb";
  const S = N.st; if (legal) S.b++; S.r += res.r || 0; if (out) S.w++; if (runs === 4) S.f++; if (runs === 6) S.s++; if (!runs && !out && !res.x) S.d++;
  const zz = N.z[Lk] = N.z[Lk] || { b: 0, r: 0, w: 0, good: 0 }; zz.b++; zz.r += runs; if (out) zz.w++;
  const lineT = ax > 0.34 ? "wide outside off" : ax > 0.12 ? "outside off" : ax < -0.14 ? "on the pads" : "on the stumps";
  let verdict = "", tip = "";
  if (N.mode === "bat") {
    const fit = m.ch._fit != null ? m.ch._fit : (m.ch.pwr === "def" || m.ch.pwr === "leave" ? 2 : 1), sh = m.ch.rawShot || m.ch.shot || (m.ch.pwr === "leave" ? "leave" : "def");
    const SHN = { def: "block", leave: "leave", drive: "cover drive", sdrive: "straight drive", loft: "lofted drive", charge: "charge", punch: "punch", flick: "flick", pull: "pull", hook: "hook", cut: "cut", late_cut: "late cut", upper_cut: "upper cut", sweep: "sweep", slog_sweep: "slog sweep", rsweep: "reverse sweep", scoop: "scoop", heli: "helicopter", leg_glance: "glance", on_drive: "on drive", off_drive: "off drive" };
    const shn = SHN[sh] || sh;
    if (fit >= 2) { S.good++; zz.good++; verdict = `✅ Textbook — ${shn} to a ${NZ[Lk]} ${lineT}`; }
    else if (fit === 1) { S.good++; zz.good++; verdict = `👍 Good option — ${shn} to a ${NZ[Lk]} ${lineT}`; }
    else if (fit === 0) { S.risky++; verdict = `⚠️ Risky — ${shn} to a ${NZ[Lk]} ${lineT}`; tip = NTIP[Lk]; }
    else { S.bad++; verdict = `❌ Wrong shot — ${shn} to a ${NZ[Lk]} ${lineT}`; tip = NTIP[Lk]; }
    if (out && fit >= 1) tip = tip || "Right idea — sometimes the bowler just wins. Stay with it.";
  } else {
    const wideB = ax > 0.40, pads = ax < -0.08, offC = ax >= 0.08 && ax <= 0.36;
    let q;
    if (Lk === "T") q = [-1, "Full toss — easy pickings"];
    else if (sp) q = Lk === "S" ? [-1, "Long hop — dragged it down"] : Lk === "Y" ? [0, "Too full for a spinner — it's a half-volley/yorker gamble"] : pads ? [0, "Drifting onto the pads — easy to sweep or flick"] : wideB ? [0, "Too wide — free to cut or leave"] : Lk === "F" ? [2, "Tossed up — inviting the drive, good for wickets"] : [2, "Good length on a tight line"];
    else if (Lk === "Y") q = pads ? [0, "Yorker but onto the pads — can be flicked"] : [2, "Yorker nailed"];
    else if (Lk === "F") q = pads ? [-1, "Half-volley on the pads — easy runs"] : wideB ? [1, "Full and wide — a decent death ball, risky earlier"] : [0, "In the slot — hittable"];
    else if (Lk === "G") q = offC ? [2, "Good length in the corridor — perfect"] : pads ? [0, "Good length but drifting on the pads"] : wideB ? [0, "Good length but too wide — easy leave"] : [1, "Good length on the stumps — tight"];
    else if (Lk === "S") q = wideB || ax > 0.25 ? [-1, "Short and wide — cut fodder"] : [1, "Back of a length into the body"];
    else q = (inn.bc || 0) > 2 ? [0, "Another bouncer — he's waiting for it"] : [2, "Bouncer at the body — good surprise ball"];
    const rep = (inn.spotHist && inn.spotHist[bowl] || []).slice(-3), same = rep.length >= 3 && rep.every(e => Math.abs(e.ax - ax) < 0.09 && Math.abs(e.ay - (ay || 0)) < 0.09);
    if (q[0] >= 1) { S.good++; zz.good++; } else if (q[0] === 0) S.risky++; else S.bad++;
    verdict = `${q[0] >= 2 ? "✅" : q[0] === 1 ? "👍" : q[0] === 0 ? "⚠️" : "❌"} ${q[1]}${runs >= 4 ? ` — went for ${runs}` : out ? " — and he's out!" : ""}`;
    if (same) tip = "Same spot three balls running — batters line that up. Change length, line or pace.";
    else if (q[0] <= 0) tip = sp ? "Spin: land it on a good length around off, toss it up to tempt a drive, use the arm ball to keep him honest" : "Pace: hit the top of off (good length outside off), mix in a yorker or a bouncer, never feed the pads";
  }
  N.last = { verdict, tip, b: S.b };
  say(m, `🥅 Coach: ${verdict}${/[.!?]$/.test(verdict) ? "" : "."}${tip ? " " + tip + (/[.!?]$/.test(tip) ? "" : ".") : ""}`, "info");
  if (S.b >= N.balls) N.end = 1;
}
function netsFinish(m) {
  const N = m.nets; if (!N) return;
  m.ph = "done"; m.need = null; m.dl = 0; N.done = 1;
  const S = N.st, pct = S.b ? Math.round(100 * S.good / Math.max(1, S.good + S.risky + S.bad)) : 0;
  m.res = { w: N.team, txt: N.mode === "bat" ? `Nets done: ${S.r} off ${S.b} balls (SR ${S.b ? Math.round(100 * S.r / S.b) : 0}), out ${S.w} times · ${pct}% right shots` : `Nets done: ${S.w} wickets, ${S.r} runs off ${S.b} balls (econ ${S.b ? (6 * S.r / S.b).toFixed(1) : "0.0"}) · ${pct}% good balls` };
  say(m, `🥅 ${m.res.txt}`, "info");
}
/* v310 career helpers */
const crIsCapt = m => !m || !m.cr || (m.cr.capt || 0) >= (m.cr.lvl === "intl" ? 4 : m.cr.lvl === "ipl" ? 3 : m.cr.lvl === "state" ? 2 : 1);
function crMoment(m) { /* the user's cricketer is on strike, or bowling this over, with a ball to play */
  if (!m.cr || m.ph !== "inn") return false; const inn = m.inn[m.cur]; if (!inn) return false;
  const ci = m.cr.i, bat = inn.bat === m.cr.team && inn.st === ci, bowl = inn.bowl === m.cr.team && inn.bow === ci;
  if (m.cr.skip && m.cr.skip.cur === m.cur && ((bat && m.cr.skip.s === "bat") || (bowl && m.cr.skip.s === "bowl"))) return false; /* v317: the user chose to sim the rest of this innings / these spells */
  return (bat || bowl) && (m.need === "ball" || m.need === "pause");
}
function crRebase(m, d, now) { /* after a fast-forward the clock fields point into the future: bring them back to real time */
  const fx = (o, k) => { if (o && typeof o[k] === "number" && o[k] > now) o[k] = Math.max(now, o[k] - d); };
  ["dl", "at", "impHoldAt"].forEach(k => fx(m, k)); if (m.ch) fx(m.ch, "bAt"); if (m.wd) m.wd.at = now;
  if (m.dl && m.dl < now + 2000 && m.need === "ball") m.dl = now + (m.bs || 30) * 1000;
}
/* returns true when the tournament state changed */
function tourStep(t, s, now, online) {
  if (!t || t.stage === "done") return false;
  if (t.gate0) { /* v557: waiting for everyone to tap Ready before round 1 */
    const hum = k => !!(s && s.teams && s.teams[k] && !s.teams[k].ai && !s.teams[k].auto);
    const need = String(t.need || "").split(",").filter(k => k && hum(k)); const nk = need.join(",");
    if (!need.length || need.every(k => t.rdy && t.rdy[k])) { t.gate0 = 0; t.rdy = {}; t.need = ""; startRound(t, s, now); return true; }
    if (t.need !== nk) { t.need = nk; return true; } return false;
  }
  let ch = false;
  if (t.mode === "auto") online = () => false;
  const hasActiveHuman = t.ms.some(m => m.ph !== "done" && (online(m.a) || online(m.b)));
  for (const m of t.ms) {
    /* v401 Fair Autopilot: track human teams using Auto-AI (30% of match overs grace anytime -> Stand-In AI) */
    if (!m.cr && !m.nets && m.ph === "inn" && s && s.teams) {
      const innA = m.inn && m.inn[m.cur];
      if (innA) {
        const graceB = Math.max(6, Math.round((m.ov || 10) * 6 * 0.30));
        const bKey = m.cur + ":" + innA.B;
        if (m._abKey !== bKey) {
          m._abKey = bKey;
          m.autoB = m.autoB || {}; m.standIn = m.standIn || {};
          for (const tm of [m.a, m.b]) {
            const T = s.teams[tm];
            if (false && T && !T.ai && T.auto) {
              m.autoB[tm] = (m.autoB[tm] || 0) + 1;
              if (m.autoB[tm] > graceB) m.standIn[tm] = 1;
            }
          }
        }
      }
    }
    let onl = online;
    if (m.cr && !crIsCapt(m) && m.ph !== "done") {
      const oCap = onl;
      onl = tm => (m.need === "ball" || m.need === "pause" || m.need === "brk") && oCap(tm);
    }
    if (m.cr && !m.cr.full && m.ph !== "done") { /* v311: "whole match" careers are played ball by ball like any match. v310 career: the computer plays everything except the user's own balls, and those it skips past instantly */
      const o0 = online; onl = tm => tm === m.cr.team && m.need === "ball" && crMoment(m) && o0(tm);
      if (!m.pz && o0(m.cr.team) && !crMoment(m)) {
        let T = now, k = 0; const off = () => false;
        const w0 = Date.now(); /* v317: a long (first-class) fast-forward is done in slices so the server never freezes for other rooms */
        while (m.ph !== "done" && !crMoment(m) && k++ < 200000 && (k % 400 || Date.now() - w0 < 120)) { T += 250; step(m, T, off); }
        if (T > now) crRebase(m, T - now, now);
        ch = true; m.crFF = (m.crFF || 0) + 1;
        if (m.ph === "done") continue;
      }
    }
    m.hum = { [m.a]: !!onl(m.a), [m.b]: !!onl(m.b) };
    const cpu = !m.cr && !onl(m.a) && !onl(m.b); m.sp = cpu ? (t.spd || 1) : 1; /* v312: a career match always has a person watching — never treat it as computer-only (that hid the next ball from the phone) */ // speed-up only when no one is playing this match
    if (m.skip && cpu && m.ph !== "done") { // ⏭ jump straight to the result
      let T = now, k = 0; const off = () => false; while (m.ph !== "done" && k++ < 400000) { T += 250; step(m, T, off); }
      m.skip = 0; m.dl = 0; ch = true; if (m.ph === "done" && !m.nets && !m.cr) recordMatch(t, m); continue;
    }
    const isHumTm = k => !!(t.mode !== "auto" && s && s.teams && s.teams[k] && !s.teams[k].ai && !s.teams[k].auto);
    if (m.pzq && m.ph !== "done") { m.pz = { by: m.pzq, at: now }; m.pzq = 0; say(m, `⏸ ${m.pz.by} paused the match. AI will NOT take over until resumed.`, "info"); ch = true; }
    // v474: If a human-owned team (not on Auto-AI) is disconnected during a live match, hold the match instead of letting AI play for them!
    if (!m.cr && !m.nets && m.ph !== "done" && t.mode !== "auto") {
      const offHum = [m.a, m.b].find(k => isHumTm(k) && !online(k));
      if (offHum) {
        if (!m.pz) { m.pz = { by: offHum, at: now, waitHum: 1 }; say(m, `⏸ Waiting for ${offHum} to reconnect — AI will not start or play for them.`, "info"); ch = true; }
      } else if (m.pz && m.pz.waitHum) {
        const d = now - m.pz.at; if (m.dl) m.dl += d; if (m.at) m.at += d;
        say(m, `▶ ${m.pz.by} is back — match resumed.`, "info"); m.pz = null; ch = true;
      }
    }
    // v474: Manual pauses NEVER auto-resume after 10 minutes — supports multi-day friend tournaments!
    if (m.pz && m.pz.to && now >= m.pz.until) { const d = now - m.pz.at; if (m.dl) m.dl += d; if (m.at) m.at += d; say(m, `▶ Timeout over — play resumes.`, "info"); m.pz = null; ch = true; } /* v552: a strategic timeout lasts 2.5 minutes at most */
    try { if (coachTick(m, now, k => isHumTm(k) && online(k))) ch = true; } catch (e) { }
    if (m.pz) continue; // paused: nothing moves until someone resumes
    if (m.ph !== "done") { // watchdog: if both sides locked in but ball stalled, kick after 20s; never force-start toss/XI for humans
      const sg = m.n + ":" + m.need + ":" + m.dl + ":" + (m.ch ? Object.keys(m.ch).join("") : "");
      const waitingHumanStart = ((m.ph === "toss" || m.need === "xi") && (isHumTm(m.a) || isHumTm(m.b))) || waits613(m, onl) || brkWait613(m, now, onl);
      if (!m.wd || m.wd.sg !== sg) m.wd = { sg, at: now };
      else if (!waitingHumanStart && now - m.wd.at > ((m.need === "ball" && m.ch && m.ch.bat && m.ch.bowl) ? 20000 : 120000)) { m.dl = now - 1; m.wd.at = now; if (m.need === "ball" && m.ch) m.ch.bAt = m.ch.bAt || now; ch = true; }
    }
    if (step(m, now, onl)) {
      if (m.ph === "done") { if (!m.nets && !m.cr) recordMatch(t, m); ch = true; }
      else if (!cpu || !hasActiveHuman) ch = true;
      else {
        const inn = m.inn[m.cur];
        if (m.ph === "brk" || m.need === "bowler" || (inn && inn.B % 6 === 0 && m.need === "pause")) ch = true;
      }
    }
  }
  if (t.ms.length && t.ms.every(m => m.ph === "done")) {
    const isHumNext = k => !!(t.mode !== "auto" && s && s.teams && s.teams[k] && !s.teams[k].ai && !s.teams[k].auto);
    const next = t.stage === "league";
    let np = [];
    if (next && t.ri < t.rounds.length - 1) np = [].concat(...t.rounds[t.ri + 1]).filter(Boolean);
    else if (next && !t.nf) { const tb = table(t); np = tb.length >= 2 ? [tb[0].k, tb[1].k] : t.teams; }
    // v474: Require Ready from every human-owned team in the next match (including Final!), EVEN IF currently offline — AI will never auto-start it!
    const need = next && t.mode !== "auto" ? np.filter(k => isHumNext(k)) : [];
    if (need.length) {
      const nk = need.join(","); if (t.need !== nk) { t.need = nk; ch = true; } t.rdy = t.rdy || {}; t.wait = 0;
      if (need.every(k => t.rdy[k])) { advance(t, s, now); ch = true; }
    } else if (!t.wait) { t.wait = now + (t.mode === "auto" ? 9000 : 15000) / (t.spd || 1); ch = true; }
    else if (now >= t.wait) { advance(t, s, now); ch = true; }
  }
  return ch;
}
function advance(t, s, now) {
  t.rdy = {}; t.need = ""; t.wait = 0;
  if (t.stage === "league" && t.ri < t.rounds.length - 1) { t.ri++; startRound(t, s, now); }
  else if (t.stage === "league" && t.nf) { t.champ = table(t)[0].k; t.stage = "done"; } // series without a final: best record wins
  else if (t.stage === "league") { const tb = table(t); t.fin = [tb[0].k, tb[1].k]; t.stage = "final"; startRound(t, s, now); }
  else { const f = t.ms[0]; t.champ = f.res.w === "tie" ? (table(t)[0] || {}).k || f.a : f.res.w; t.stage = "done"; }
}
/* change the field between balls (bowling side only) */
function setField(m, team, f) {
  const inn = cur(m); if (!inn || m.ph !== "inn" || team !== inn.bowl || inn.bow == null) return false;
  if (!["ball", "bowl", "pause"].includes(m.need) || !fieldsAllowed(m, inn).includes(f) || inn.fld === f) return false;
  if (m.need === "ball" && m.ch.bowl) return false; // delivery already locked in
  inn.fld = f;
  if (m.tac || m.sk) {
    const ph = phaseOf(m, inn);
    inn.spots = presetSpots(f, ph);
    inn.cust = inn.spots.slice();
  }
  if (m.ch) m.ch.fldOpen = 0; if (m.need === "ball" || m.need === "bowl") { fldKeep(m); } say(m, `🧲 ${team} change the field: ${FNAME[f]}.`, "info"); return true;
}
/* pause / resume a match (either team playing in it) */
/* ===================== v552 COACH ROOM =====================
   Every team's coach now has a role in the match (humans included):
   - a GAME PLAN chosen before ball 1 (small effect, all match),
   - one STRATEGIC TIMEOUT per innings: a talk with the coach (ready-made answers from the match data, no AI service),
     ending with a 2-over plan (bigger effect, 12 balls) and calming rattled players. Computer teams take theirs too.
   - one-line TIPS between overs, a SCOUTING note before the match and a REVIEW after it.
   Effects are small (2.5% game plan, 6% timeout plan) and scale with the coach's match skill. */
const CPLAN = {
  bat: {
    attack:  { n: "Attack now", d: "Go after the bowling: more boundaries, a little more risk", f: { 4: 1, 6: 1.2, w: .6, d: -.5 } },
    rotate:  { n: "Rotate the strike", d: "Ones and twos, keep the board moving, no silly risks", f: { 1: 1, 2: .8, d: -.8, w: -.4 } },
    protect: { n: "Protect wickets", d: "Low risk now, build a platform for the end", f: { w: -1, 4: -.35, 6: -.6, d: .3 } }
  },
  bowl: {
    squeeze: { n: "Squeeze", d: "Stump to stump, build dots and frustration", f: { d: 1, 1: -.3, 4: -.4, 6: -.3 } },
    wickets: { n: "Attack for wickets", d: "Full and probing, catchers in", f: { w: 1, 4: .35, 6: .2 } },
    death:   { n: "Yorkers & slower balls", d: "Take the big shot away", f: { 6: -1, 4: -.35, 1: .3, w: .2 } }
  }
};
const C_WEAK = { spinW: "spin", shortW: "the short ball", slowW: "slower balls", wideW: "wide lines outside off", yorkW: "yorkers", paceW: "raw pace" };
const C_STR = { pace: "pace", spin: "spin", short: "short balls", wide: "width", pow: "power hitting", slow: "slower balls", york: "full balls" };
const C_FLAVOR = {
  pace_blitz: ["Pace and nerve win this.", "Hit the hard length, finish with yorkers."],
  spin_architect: ["Spin will strangle them.", "Choke the middle overs and the wickets come."],
  star_hunter: ["Back your stars.", "Big players win big moments."],
  moneyball: ["Play the percentages.", "Small edges add up."],
  balanced_builder: ["Stay calm, trust the process.", "One over at a time."]
};
function cDir(m, team) { m._cdir = m._cdir || {}; if (!m._cdir[team]) { let d = null; try { d = _CoachesMod && _CoachesMod.coachDirective ? _CoachesMod.coachDirective(team) : null; } catch (e) { } m._cdir[team] = { name: (d && d.name) || "Coach", style: (d && d.style) || "balanced_builder", mul: clamp(1 + (((d && d.skill) || 85) - 85) * 0.03, .85, 1.25) }; } return m._cdir[team]; }
function cCtx(m, team) {
  const inn = m.inn[m.cur]; if (!inn) return null;
  const tb = TB(m, inn), left = Math.max(0, tb - inn.B), bat = inn.bat === team, chase = m.cur % 2 === 1 && m.inn[m.cur - 1];
  const tgt = chase ? m.inn[m.cur - 1].R + 1 : null, need = chase ? tgt - inn.R : null;
  const rr = inn.B ? inn.R / inn.B * 6 : 0, req = chase && left ? need / left * 6 : null;
  const ph = inn.B < tb * .3 ? "pp" : inn.B < tb * .8 ? "mid" : "death", par = Math.round(m.ov * 8.4);
  return { inn, tb, left, bat, chase: !!chase, tgt, need, rr, req, ph, par, ov: `${Math.floor(inn.B / 6)}.${inn.B % 6}` };
}
function cPick(m, team, side) { /* the plan this coach recommends right now, and why */
  const c = cCtx(m, team), st = cDir(m, team).style; if (!c) return { id: side === "bat" ? "rotate" : "squeeze", why: "" };
  const { inn, left, req, rr, ph } = c;
  if (side === "bat") {
    if (c.chase && req != null && (req > rr + 2 || (left <= 24 && req > 9))) return { id: "attack", why: `the rate has climbed to ${req.toFixed(1)}` };
    if (inn.W >= 5 && left > 30) return { id: "protect", why: `we've lost ${inn.W} already` };
    if (ph === "death") return { id: "attack", why: "it's the death overs" };
    if (ph === "pp" && inn.W <= 1) return st === "moneyball" || st === "balanced_builder" ? { id: "rotate", why: "a steady start sets up the innings" } : { id: "attack", why: "the field is up" };
    return st === "star_hunter" || st === "pace_blitz" ? { id: "attack", why: "we have the hitters to go now" } : { id: "rotate", why: "keep the scoreboard moving" };
  }
  if (ph === "death") return { id: "death", why: "they'll be swinging at everything" };
  if (c.chase && req != null && req > 10) return { id: "squeeze", why: `they need ${req.toFixed(1)} an over, make every ball count` };
  if (ph === "pp") return st === "spin_architect" ? { id: "squeeze", why: "dots early build pressure" } : { id: "wickets", why: "early wickets break an innings" };
  return st === "star_hunter" || st === "pace_blitz" ? { id: "wickets", why: "a wicket now kills their momentum" } : { id: "squeeze", why: "the middle overs are where we squeeze" };
}
function cBowlersLeft(m, inn) { const q = quota(m); return (inn.bx || []).map(i => ({ i, o: (inn.bw[i] ? inn.bw[i].b : 0) / 6, w: inn.bw[i] })).filter(x => x.w || isBowler(x.i)).map(x => ({ ...x, left: Math.max(0, q - Math.ceil(x.o - 1e-9)), econ: x.w && x.w.b ? x.w.r / x.w.b * 6 : null })); }
function cGap(m, inn) { let best = 180, bs = -1; for (let a = 0; a < 360; a += 5) { const g = gaps(a, inn.fld, inn.spots), sc = Math.min(g.inner, 25) + Math.min(g.deep, 30); if (sc > bs) { bs = sc; best = a; } } return posName(best, true); }
function cScoring(inn) { const z = (inn.zm || []).filter(x => inn.B - x[0] <= 18); if (z.length < 3) return null; let best = null, bn = 0; for (const x of z) { const near = z.filter(y => adiff(x[1], y[1]) <= 20); const r = near.reduce((a, y) => a + y[2], 0); if (near.length >= 3 && r > bn) { bn = r; best = x[1]; } } return best == null ? null : { pos: posName(best, true), r: bn }; }
function cDanger(m, team) { /* the opposition danger: their best batter still to come or at the crease, or their best and weakest bowler */
  const c = cCtx(m, team); if (!c) return [];
  const { inn } = c, out = [];
  if (!c.bat) {
    const cand = [inn.st, inn.ns, ...(inn.yet || [])].filter(i => i != null).sort((a, b) => batSkill(b) - batSkill(a))[0];
    if (cand != null) { const [s, w] = traits(cand); out.push(`${nm(cand)} is their danger man — strong on ${C_STR[s] || s}, but he struggles against ${C_WEAK[w] || w}.`); }
  } else {
    const L = cBowlersLeft(m, inn).filter(x => x.left > 0);
    const best = L.slice().sort((a, b) => bowlSkill(b.i) - bowlSkill(a.i))[0], weak = L.slice().sort((a, b) => (b.econ || 0) - (a.econ || 0) || bowlSkill(a.i) - bowlSkill(b.i))[0];
    if (best) out.push(`${nm(best.i)} has ${best.left} over${best.left > 1 ? "s" : ""} left — respect him, see him off.`);
    if (weak && (!best || weak.i !== best.i)) out.push(`Target ${nm(weak.i)}${weak.econ != null ? ` (going at ${weak.econ.toFixed(1)})` : ""} — that's where our runs are.`);
  }
  return out;
}
function cOpen(m, team) {
  const c = cCtx(m, team), d = cDir(m, team); if (!c) return [];
  const { inn } = c, L = [];
  if (c.bat) L.push(c.chase ? `We need ${c.need} off ${c.left} balls — ${c.req != null ? c.req.toFixed(1) : "-"} an over. We're going at ${c.rr.toFixed(1)}.` : `${inn.R}/${inn.W} after ${c.ov} overs. Par here is around ${c.par}.`);
  else L.push(c.chase ? `They need ${c.need} off ${c.left} — ${c.req != null ? c.req.toFixed(1) : "-"} an over.` : `They're ${inn.R}/${inn.W} after ${c.ov}. Par is around ${c.par}.`);
  if (c.chase && c.req != null) L.push(c.bat ? (c.req > c.rr + 2 ? "We're behind the rate. We need one big over, soon." : c.req < c.rr - 1 ? "We're ahead. No need to panic, just keep wickets." : "It's level. Whoever wins the next two overs wins this.") : (c.req > 11 ? "They're under pressure. Keep it tight and they'll gift us wickets." : c.req < 7 ? "They're cruising. We need wickets now, not dots." : "It's in the balance."));
  L.push(...cDanger(m, team).slice(0, 1));
  const f = C_FLAVOR[d.style] || C_FLAVOR.balanced_builder; L.push(f[(inn.B / 6 | 0) % f.length]);
  return L;
}
function cAnswer(m, team, topic) {
  const c = cCtx(m, team); if (!c) return "Let's wait for the next innings.";
  const { inn } = c, side = c.bat ? "bat" : "bowl";
  if (topic === "plan") { const p = cPick(m, team, side), P = CPLAN[side][p.id]; return `My call: ${P.n}. ${P.d}. Why? Because ${p.why}.`; }
  if (topic === "danger") { const d = cDanger(m, team); return d.length ? d.join(" ") : "No one stands out. Play the ball, not the name."; }
  if (topic === "field") {
    if (c.bat) return `Their field leaves the biggest gap at ${cGap(m, inn)}. Aim there and we'll get our runs.`;
    const z = cScoring(inn); return z ? `They've taken ${z.r} runs around ${z.pos} lately. Put a man there.` : `Nothing clear yet. Keep the ${c.ph === "death" ? "long-on, long-off and deep square" : "single saved and one man deep on each side"}.`;
  }
  if (topic === "bowl") {
    if (c.bat) { const st = inn.st != null ? inn.bt[inn.st] : null; return st && st.b >= 8 ? `${nm(inn.st)} is set (${st.r} off ${st.b}). Let him take more of the strike.` : `Both batters are still new. Give them two overs to settle before the big shots.`; }
    const L = cBowlersLeft(m, inn).filter(x => x.left > 0 && x.i !== inn.bow);
    if (!L.length) return "We're out of options — whoever's left has to do it.";
    const [, w] = inn.st != null ? traits(inn.st) : [null, null];
    const fit = L.find(x => (w === "spinW" && isSpin(x.i)) || (w === "paceW" && !isSpin(x.i) && bowlSkill(x.i) >= 80) || (w === "yorkW" && special(x.i) && special(x.i).d === "york") || (w === "shortW" && !isSpin(x.i)) || (w === "slowW" && !isSpin(x.i)));
    const pick = fit || L.slice().sort((a, b) => bowlSkill(b.i) - bowlSkill(a.i))[0];
    const keep = c.ph !== "death" ? L.filter(x => !isSpin(x.i) && bowlSkill(x.i) >= 85 && x.left >= 1)[0] : null;
    return `${nm(pick.i)} next${fit && inn.st != null ? ` — ${last(inn.st)} struggles against ${C_WEAK[w] || "it"}` : ""}.${keep && keep.i !== pick.i ? ` Save ${last(keep.i)} for the death.` : ""}`;
  }
  return cOpen(m, team).join(" ");
}
function cTip(m, team) {
  const c = cCtx(m, team); if (!c) return null;
  const { inn } = c;
  if (!c.bat) {
    const z = cScoring(inn); if (z && z.r >= 8) return `They keep scoring around ${z.pos} — think about a man there.`;
    const L = cBowlersLeft(m, inn).filter(x => x.w && x.w.b >= 12 && x.econ >= 11); if (L.length) return `${last(L[0].i)} is going at ${L[0].econ.toFixed(1)} — maybe give him a break.`;
    if (inn.st != null) { const [, w] = traits(inn.st); return `${last(inn.st)} struggles against ${C_WEAK[w] || w}.`; }
    return null;
  }
  if (c.chase && c.req != null && c.req > c.rr + 2.5 && c.left > 6) return `Rate's up to ${c.req.toFixed(1)}. We need a boundary this over.`;
  const d = cDanger(m, team); return d[d.length - 1] || null;
}
function cScout(m, team) {
  const opp = team === m.a ? m.b : m.a, xi = (m.xi && m.xi[opp]) || []; if (!xi.length) return [];
  const bt = xi.slice().sort((a, b) => batSkill(b) - batSkill(a))[0], bw = xi.filter(i => isBowler(i)).sort((a, b) => bowlSkill(a) - bowlSkill(b))[0];
  const L = []; if (bt != null) { const [s, w] = traits(bt); L.push(`Danger man: ${nm(bt)} — strong on ${C_STR[s] || s}, weak against ${C_WEAK[w] || w}.`); }
  if (bw != null) L.push(`Their weakest bowling option is ${nm(bw)}. Target his overs.`);
  return L;
}
function cReview(m, team) {
  const mine = m.inn.filter(I => I && I.bat === team && !I.so)[0], theirs = m.inn.filter(I => I && I.bowl === team && !I.so)[0]; if (!mine || !theirs) return [];
  const L = [], won = m.res && m.res.w === team;
  L.push(won ? "Well played. A good win." : m.res && m.res.w === "tie" ? "A tie. Small margins." : "Not our day. Here's what I saw:");
  const bats = Object.entries(mine.bt).filter(([, b]) => b.b > 0).sort((a, b) => b[1].r - a[1].r);
  if (bats[0]) L.push(`Batting: ${nm(+bats[0][0])} top-scored with ${bats[0][1].r} off ${bats[0][1].b}.${mine.W >= 7 ? " We lost too many wickets — protect the middle order next time." : ""}`);
  const bw = Object.entries(theirs.bw).filter(([, w]) => w.b >= 6).map(([i, w]) => ({ i: +i, e: w.r / w.b * 6, w: w.w }));
  const best = bw.slice().sort((a, b) => b.w - a.w || a.e - b.e)[0], worst = bw.slice().sort((a, b) => b.e - a.e)[0];
  if (best) L.push(`Bowling: ${nm(best.i)} was the pick (${best.w} wkt${best.w === 1 ? "" : "s"}, econ ${best.e.toFixed(1)}).`);
  if (worst && worst.e >= 10 && (!best || worst.i !== best.i)) L.push(`${nm(worst.i)} went at ${worst.e.toFixed(1)} — rethink his role or his field.`);
  return L;
}
function cApply(m, inn, p) { /* game plan + timeout plan effects on this ball */
  if (!m.gp && !m.tp) return;
  const add = (f, k) => { for (const key in f) if (p[key] != null) p[key] *= Math.max(.5, 1 + f[key] * k); };
  for (const [team, side] of [[inn.bat, "bat"], [inn.bowl, "bowl"]]) {
    const cm = cDir(m, team).mul, g = m.gp && m.gp[team], t = m.tp && m.tp[team];
    if (g && g[side] && CPLAN[side][g[side]]) add(CPLAN[side][g[side]].f, .025 * cm);
    if (t && t.side === side && t.inn === m.cur && inn.B < t.to && CPLAN[side][t.id]) add(CPLAN[side][t.id].f, .06 * cm);
  }
}
function cCalm(m, team) { const inn = m.inn[m.cur]; if (!inn || !inn.md) return; for (const k in inn.md) { const i = +k, ours = inn.bat === team ? inn.xi.includes(i) : (inn.bx || []).includes(i); if (ours && inn.md[k] < 0) inn.md[k] = +(inn.md[k] * .4).toFixed(3); } }
function cTimeoutOk(m, team) { const inn = m.inn[m.cur]; return !!(inn && m.ph === "inn" && m.cur < 2 && !inn.so && !m.pz && !m.pzq && (team === m.a || team === m.b) && !(m.tou && m.tou[team] && m.tou[team][m.cur]) && inn.B >= 6 && inn.B % 6 === 0 && inn.B <= TB(m, inn) - 6); }
function cPlanTalk(m, team) { const c = cCtx(m, team), side = c && c.bat ? "bat" : "bowl", rec = cPick(m, team, side); return { side, rec: rec.id, opts: Object.entries(CPLAN[side]).map(([id, P]) => ({ id, n: P.n, d: P.d })) }; }
function coachAct(m, team, a, v, now) {
  if (!m || (team !== m.a && team !== m.b)) return false;
  m.ct = m.ct || {}; const ct = m.ct[team] = m.ct[team] || {};
  if (a === "gp") { const i0 = m.inn[0]; if (i0 && (m.cur > 0 || i0.B >= 6)) return false; const b = v && CPLAN.bat[v.bat] ? v.bat : null, w = v && CPLAN.bowl[v.bowl] ? v.bowl : null; if (!b && !w) return false; m.gp = m.gp || {}; m.gp[team] = { ...(m.gp[team] || {}), ...(b ? { bat: b } : {}), ...(w ? { bowl: w } : {}) }; return true; }
  if (a === "to") {
    if (!cTimeoutOk(m, team)) return false;
    (m.tou = m.tou || {})[team] = { ...(m.tou[team] || {}), [m.cur]: 1 };
    m.pz = { by: team, at: now, to: 1, until: now + 600000 };
    ct.talk = { inn: m.cur, open: cOpen(m, team), qa: [], ...cPlanTalk(m, team), pick: null, coach: cDir(m, team).name };
    cCalm(m, team); say(m, `⏱ ${team} take a strategic timeout — ${cDir(m, team).name} has the players in a huddle.`, "info"); return true;
  }
  const inTO = m.pz && m.pz.to && m.pz.by === team && ct.talk;
  if (a === "q") { if (!inTO || !["plan", "danger", "field", "bowl"].includes(v) || ct.talk.qa.length >= 8) return false; ct.talk.qa.push({ q: v, a: cAnswer(m, team, v) }); return true; }
  if (a === "tp") { if (!inTO || !CPLAN[ct.talk.side][v]) return false; const inn = m.inn[m.cur]; (m.tp = m.tp || {})[team] = { side: ct.talk.side, id: v, inn: m.cur, to: inn.B + 12 }; ct.talk.pick = v; return true; }
  if (a === "end") { if (!inTO) return false; const d = now - m.pz.at; if (m.dl) m.dl += d; if (m.at) m.at += d; m.pz = null; say(m, `▶ Play resumes after the ${team} timeout.`, "info"); return true; }
  return false;
}
function coachTick(m, now, isHum) { /* game plans, between-over tips, computer timeouts, scouting and the review */
  if (!m || m.nets) return false; let ch = false; m.ct = m.ct || {};
  for (const team of [m.a, m.b]) {
    const ct = m.ct[team] = m.ct[team] || {};
    if (!ct.scout && m.xi && m.xi[m.a] && m.xi[m.b]) { ct.scout = cScout(m, team); ct.coach = cDir(m, team).name; ct.style = cDir(m, team).style; ch = true; }
    if (!(m.gp && m.gp[team]) && m.xi && m.xi[team]) { const st = cDir(m, team).style; (m.gp = m.gp || {})[team] = { bat: st === "pace_blitz" || st === "star_hunter" ? "attack" : "rotate", bowl: st === "pace_blitz" ? "death" : st === "star_hunter" ? "wickets" : "squeeze" }; ch = true; }
  }
  if (m.ph === "done") { for (const team of [m.a, m.b]) { const ct = m.ct[team]; if (ct && !ct.rev) { ct.rev = cReview(m, team); ch = true; } } return ch; }
  const inn = m.inn[m.cur]; if (!inn || m.ph !== "inn" || inn.so || m.cur >= 2) return ch;
  const key = m.cur + ":" + inn.B; if (inn.B % 6 !== 0 || inn.B === 0 || m._ctk === key) return ch; m._ctk = key;
  const tb = TB(m, inn);
  for (const team of [m.a, m.b]) {
    const ct = m.ct[team], hum = isHum ? isHum(team) : false;
    if (hum) { const x = cTip(m, team); if (x) { ct.tip = { k: key, x }; ch = true; } continue; }
    if (!(m.tou && m.tou[team] && m.tou[team][m.cur]) && inn.B <= tb - 6) { /* computer coach's timeout: batting side around 60% of the innings, bowling side around 40% or when the runs are flowing */
      const bat = inn.bat === team, rr = inn.B ? inn.R / inn.B * 6 : 0;
      const go = bat ? inn.B >= tb * .6 : (inn.B >= tb * .4 || (inn.B >= tb * .25 && rr > 10));
      if (go) { (m.tou = m.tou || {})[team] = { ...(m.tou[team] || {}), [m.cur]: 1 }; const side = bat ? "bat" : "bowl", p = cPick(m, team, side); (m.tp = m.tp || {})[team] = { side, id: p.id, inn: m.cur, to: inn.B + 12 }; cCalm(m, team); say(m, `⏱ ${team} strategic timeout — ${cDir(m, team).name}: "${CPLAN[side][p.id].n}".`, "info"); ch = true; }
    }
  }
  return ch;
}
function pauseMatch(m, team, on, now) {
  if (!m || m.ph === "done" || (team !== m.a && team !== m.b)) return false;
  if (on) { if (m.pz || m.pzq) return false; m.pzn = m.pzn || {}; m.pzn[team] = (m.pzn[team] || 0) + 1; m.pzq = team; return true; }
  if (m.pzq) { m.pzq = 0; return true; }
  if (!m.pz) return false; if (m.pz.to && m.pz.by !== team) return false; /* v552: only the team that called a timeout can end it early */ const d = now - m.pz.at; if (m.dl) m.dl += d; if (m.at) m.at += d; say(m, `▶ ${team} resumed the match.`, "info"); m.pz = null; return true;
}
/* what phones receive: hide the side choices until the ball is bowled */
/* the "⭐ Suggested" pick on the bowler / next-batter cards is what the Smart AI itself would choose here (phase roles, death overs saved, matchups) */
function sugFor(m, inn) { if (!inn || (m.need !== "bowler" && m.need !== "bat")) return undefined; if (m._sgN === m.n) return m._sg; let v; try { v = m.need === "bowler" ? aiBowler(m, inn) : aiNextBat(m, inn, false); } catch (e) { v = undefined; } m._sgN = m.n; m._sg = v; return v; }
const VN_PUB = Object.fromEntries(Object.entries(VENUES).map(([k, v]) => [k, [v.n, v.c]])); /* v554: home grounds for the fixtures list */
function pubTour(t, now) {
  if (!t) return null;
  const lv = {}, ids = new Set(Object.keys(t.rDelta || {})); for (const m of t.ms) for (const i in (m.lv || {})) ids.add(i); for (const i of ids) { const d = liveFor(t, +i); if (d[0] || d[1]) lv[i] = d; } /* the live rating swing the engine uses, for the app to show */
  return { ...t, vn: VN_PUB, lv, fbw: undefined, bth: undefined, tfm: undefined, look: undefined, wl: undefined, res: t.res.map(({ card, ...x }) => x), tb: table(t), wait: t.wait ? Math.max(0, t.wait - now) : 0, ms: t.ms.map(m => { const inn = m.inn[m.cur];
    const isDone = m.ph === "done"; /* v374: the QA logs (~45 KB) travel only once, when the match is over */
    const cleanInn = m.inn.map(I => I ? { ...I, lz: undefined, bd: undefined, spotHist: undefined, batShHist: undefined, zm: undefined, aimH: undefined, qaBalls: isDone ? I.qaBalls : undefined, qaFlags: isDone ? I.qaFlags : undefined, qaOvers: isDone ? I.qaOvers : undefined } : I);
    return { ...m, lv: undefined, rvq: m.rvq ? { side: m.rvq.side } : undefined, _pendRes: undefined, _rr: undefined, inn: cleanInn, /* never send the true DRS answer to the phones */ com: (m.com || []).slice(0, 10), hint: (m.need === "ball" && (!m.ch || !m.ch.bowl)) ? m.hint : undefined, bth: undefined, tfm: undefined, look: undefined, xi: undefined, ts: undefined, sheet: (m.need === "xi" && m.ts) ? { xi: m.xi, done: { [m.a]: !!m.ts[m.a], [m.b]: !!m.ts[m.b] } } : undefined, bench: m.bench ? Object.fromEntries(Object.entries(m.bench).map(([k, v]) => [k, (v || []).slice(0, 12)])) : undefined, lr: undefined, lrs: undefined, wpk: undefined, wd: undefined, aiT: undefined, ch: { bat: !!m.ch.bat, bowl: !!m.ch.bowl, fldOpen: m.ch.fldOpen ? 1 : undefined, line: m.tac && m.ch.bowl ? m.ch.line : undefined, del: m.tac && m.ch.bowl ? m.ch.bowl : undefined, sw: m.tac && m.ch.bowl ? m.ch.sw : undefined, vtype: m.tac && m.ch.bowl ? m.ch.vtype : undefined, bside: m.tac && m.ch.bowl ? m.ch.bside : undefined, ax: m.tac && m.ch.bowl ? m.ch.ax : undefined, ay: m.tac && m.ch.bowl ? m.ch.ay : undefined }, left: m.dl ? Math.max(0, m.dl - (m.pz ? m.pz.at : now)) : 0, q: quota(m),
      sg: sugFor(m, inn), _sg: undefined, _sgN: undefined, h2h: undefined, cf: inn ? condF(m, inn) : undefined,
      el: m.need === "bowler" && inn ? eligible(m, inn) : [], fa: m.need === "bowler" && inn ? fieldsAllowed(m, inn) : [],
      ibb: m.need === "bowler" && inn && inn.yet && inn.yet.length ? impBatters(m, inn.bat) : undefined, ib: m.need === "bowler" && inn ? impBowlers(m, inn.bowl) : (m.need === "bat" || m.need === "open") && inn ? impBatters(m, inn.bat) : [] }; }) };
}
const tourFp = t => !t ? "" : [t.stage, t.ri, t.res.length, t.ms.map(m => m.ph + m.cur + ":" + (m.inn[m.cur] ? m.inn[m.cur].W + "/" + Math.floor(m.inn[m.cur].B / 6) : "")).join(",")].join("|");

function setTrainFocus(t, team, f) { const ok = ["auto", "power", "spin", "rotation", "death", "newball", "slower"]; if (!t || !ok.includes(f)) return false; t.coach = t.coach || { g: {}, log: {}, phil: {}, debrief: {}, n: 0 }; t.coach.focus = t.coach.focus || {}; if (f === "auto") delete t.coach.focus[team]; else t.coach.focus[team] = f; return true; }
module.exports = { setTrainFocus, coachAct, CPLAN, _coachTick: coachTick, setDevGains, setDevEffects, choosePitch, pitchOpts, nbTake, wpTake, wpShadowTake, nbGet: () => NB_W, nbbGet: () => NBB_W || NB_W, wpGet: () => WP_W, wpBatOn: () => WP_BAT_ON, _nbOpt: NB_OPT, _nbFeat: nbFeat, _wpBatFeat: wpBatFeat, _nbSet: w => { NB_W = w; }, _nbbSet: w => { NBB_W = w; }, _wpSet: w => { WP_W = w; }, _wpBatSwitch: v => { WP_BAT_ON = !!v; }, banditGet: () => BANDIT_Q, _banditSet: q => { if (q && q.bat && q.bowl) BANDIT_Q = q; }, banditOn: () => BANDIT_ON, _banditSwitch: v => { BANDIT_ON = !!v; }, banditStats, cfrGet: () => CFR_Q, _cfrSet: q => { if (q && q.reg && q.val) CFR_Q = q; }, batAiOn: () => BAT_AI_ON, bowlAiOn: () => BOWL_AI_ON, _batAiSwitch: v => { BAT_AI_ON = !!v; }, _bowlAiSwitch: v => { BOWL_AI_ON = !!v; }, cfrStats, residualOn: () => RESIDUAL_AI_ON, _residualSwitch: v => { RESIDUAL_AI_ON = !!v; }, alphaCrOn: () => ALPHACR_ON, _alphaCrSwitch: v => { ALPHACR_ON = !!v; }, alphaCrGet: () => ALPHACR_W, _alphaCrSet: w => { if (w && w.V) ALPHACR_W = w; }, alphaCrStats, _alphaCrApi: _acApi, nbWicketVal, mindScout, mindLearnt, mindWeak, duelOf, _mind: () => ({ DUEL, WKM, PAT }), venueFor, refreshVenue, crIsCapt, fcSetup, _crMoment: crMoment, setupNets, netsFinish, _AIK: AIK, _LENW: LENW, ACAD_DRILLS, devSkills, runDrill, autoTrainSquad, effBatRating, effBowlRating, review, xiPen, perfTake, perfMu, liveFor, baseBatSkill, baseBowlSkill, baseFldSkill, getSubStats, bowlPhase, ixDump, ixLoad, ixInfo, ixScore, setLookTeams, muTake, muSet, BSTY, WSTY, FINISH, ANCHOR, setSpots, setField, roleOf, pauseMatch, SK_PACE, SK_SPIN, aiBowl, aiHit, shotProf, ballKind, shotLevel, bestShotFor, pickRealShot, createTour, tourStep, submit, pubTour, tourFp, table, step, createMatch, teamXI, bestXI, runMore, noReview, intro: (m, side, done) => { if (done) { (m.introR = m.introR || []).includes(side) || m.introR.push(side); } else if (!m.introD) m.introW = 1; }, batSkill, bowlSkill, isSpin, ballProbs, fieldsAllowed, INTENTS, PACE, SPIN_D, FIELDS, quota, aiDelivery, aiBowler, isLegend, isYoung };
