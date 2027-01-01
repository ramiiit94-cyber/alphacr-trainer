"use strict";
/* Phase 1: Franchise Owner AI + Head Coach AI + Token Negotiation Market
   - Permanent Owner AI per franchise holds Tokens (cap 200), home-pitch identity, and reviews the Coach each season.
   - Movable Head Coach AI controls Auction strategy (ai.js) + Match DNA (brain.js) and carries career record & loyal players.
   - Runs once per season (< 1 ms, ~3 KB state). Zero live-match FPS overhead. */
const fs = require("fs"), path = require("path");
const FILE = process.env.COACHES_FILE || path.join(__dirname, "coaches_state.json");
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r2 = n => Math.round(n * 100) / 100;

const HOME_PITCH = {
  CSK: "dry", LSG: "dry", KKR: "slow", RR: "bal",
  MI: "flat", RCB: "flat", SRH: "flat",
  GT: "bal", PBKS: "red", DC: "bal"
};

const TEAM_CHARACTER = {
  CSK:  { identity: "Spin Fortress & Experience", desc: "Builds spin-heavy XIs for Chepauk turns and backs composed finishers." },
  MI:   { identity: "Pace, Power & Clutch Death", desc: "Hunts elite pacers and explosive boundary hitters built for Wankhede." },
  RCB:  { identity: "High-Octane Batting Blitz",  desc: "Aggressive top-order firepower tailored for Chinnaswamy chases." },
  KKR:  { identity: "Mystery Spin & All-Rounders",desc: "Stacks mystery spin and versatile hitters for Eden Gardens." },
  SRH:  { identity: "Relentless Powerplay Attack",desc: "All-out top-order pace blitz paired with express fast bowling." },
  GT:   { identity: "Disciplined All-Round Depth",desc: "Balanced bowling depth, smart chases, and strong home-ground structure." },
  RR:   { identity: "Moneyball & Youth Scouting", desc: "Finds undervalued young stars early and develops breakout talent." },
  DC:   { identity: "Balanced Youth & Pace Core", desc: "Blends fearless young batters with versatile bowling options." },
  PBKS: { identity: "Big-Hitting & Express Pace", desc: "Targets match-winning superstars and hard-hitting middle orders." },
  LSG:  { identity: "Tactical Spin & Control",    desc: "Controls middle overs with disciplined spin and smart matchups." }
};

/* Phase 2: Distinct Franchise Owner AI Personalities
   - patience : 0.25..0.90 (shifts retain/hot-seat/fire thresholds)
   - starBias : -0.06..+0.10 (owner auction override on 90+ marquee stars)
   - devSpend : 0.40..0.95 (propensity to spend surplus tokens on specialist staff & scouting)
   - pushAgg  : 0.00..0.18 (auction table game-theory price-driving aggression) */
const OWNER_TRAITS = {
  CSK:  { archetype: "Patient Builder",   patience: 0.88, starBias: -0.02, devSpend: 0.85, pushAgg: 0.04 },
  MI:   { archetype: "Dynasty Powerhouse",patience: 0.72, starBias:  0.06, devSpend: 0.90, pushAgg: 0.12 },
  RCB:  { archetype: "Star Obsessed",     patience: 0.38, starBias:  0.09, devSpend: 0.60, pushAgg: 0.15 },
  KKR:  { archetype: "Tactical Maverick", patience: 0.62, starBias:  0.03, devSpend: 0.80, pushAgg: 0.11 },
  SRH:  { archetype: "Win-Now Mogul",     patience: 0.45, starBias:  0.05, devSpend: 0.70, pushAgg: 0.13 },
  GT:   { archetype: "Analytics Purist",  patience: 0.78, starBias: -0.03, devSpend: 0.88, pushAgg: 0.08 },
  RR:   { archetype: "Youth Investor",    patience: 0.82, starBias: -0.05, devSpend: 0.92, pushAgg: 0.06 },
  DC:   { archetype: "Youth Investor",    patience: 0.58, starBias:  0.01, devSpend: 0.78, pushAgg: 0.09 },
  PBKS: { archetype: "Win-Now Mogul",     patience: 0.30, starBias:  0.08, devSpend: 0.55, pushAgg: 0.16 },
  LSG:  { archetype: "Win-Now Mogul",     patience: 0.42, starBias:  0.04, devSpend: 0.72, pushAgg: 0.12 }
};

function getOwnerProfile(teamKey) {
  const base = OWNER_TRAITS[teamKey] || { archetype: "Balanced Owner", patience: 0.60, starBias: 0.0, devSpend: 0.70, pushAgg: 0.08 };
  const ow = ensureOwner(teamKey);
  return {
    team: teamKey,
    archetype: ow.archetype || base.archetype,
    patience: ow.patience != null ? ow.patience : base.patience,
    starBias: ow.starBias != null ? ow.starBias : base.starBias,
    devSpend: ow.devSpend != null ? ow.devSpend : base.devSpend,
    pushAgg: ow.pushAgg != null ? ow.pushAgg : base.pushAgg,
    tokens: ow.tokens || 0,
    staff: ow.staff || { bat: 0, bowl: 0, fld: 0, str: 0 },
    scoutingBoost: ow.scoutingBoost || 0
  };
}

const DRILLS = {
  power_hitting:   { label: "Power Hitting",    short: "PWR", matchStyles: ["pace_blitz", "star_hunter"] },
  spin_reading:    { label: "Spin Reading",     short: "SPN", matchStyles: ["spin_architect", "moneyball"] },
  yorker_accuracy: { label: "Yorker Accuracy",  short: "YRK", matchStyles: ["pace_blitz", "balanced_builder"] },
  slower_ball:     { label: "Slower Ball / Cut",short: "SLW", matchStyles: ["spin_architect", "pace_blitz", "balanced_builder"] },
  weakness_rehab:  { label: "Weakness Rehab",   short: "FIX", matchStyles: ["moneyball", "balanced_builder", "spin_architect"] }
};

const STYLES = {
  spin_architect:   { label: "Spin Architect",   pitchPref: ["dry", "slow"],        auc: { starMul: 0.98, spinMul: 1.14, paceMul: 0.95, arMul: 1.06, ceilDelta: -0.05 }, o: { bid_spin: 0.12, tgt_spin: 0.14, bat_agg: -0.04, field_att: 0.04 } },
  pace_blitz:       { label: "Pace & Death",     pitchPref: ["flat", "red", "green"], auc: { starMul: 1.04, spinMul: 0.94, paceMul: 1.12, arMul: 1.00, ceilDelta: 0.05 },  o: { bid_pace: 0.12, tgt_pace: 0.12, bat_agg: 0.08, bowl_york: 0.10 } },
  star_hunter:      { label: "Star Hunter",      pitchPref: ["flat", "bal"],        auc: { starMul: 1.12, spinMul: 1.00, paceMul: 1.02, arMul: 0.98, ceilDelta: 0.14 },  o: { bid_star: 0.14, bid_scale: 0.05, bat_agg: 0.06 } },
  moneyball:        { label: "Moneyball",        pitchPref: ["bal", "slow", "dry"], auc: { starMul: 0.92, spinMul: 1.04, paceMul: 1.04, arMul: 1.08, ceilDelta: -0.14 }, o: { bid_scale: -0.06, bid_reserve: 0.10, bal_w: 0.12, bid_xi: 0.10 } },
  balanced_builder: { label: "All-Round Depth",  pitchPref: ["bal", "red", "flat"], auc: { starMul: 1.00, spinMul: 1.02, paceMul: 1.02, arMul: 1.14, ceilDelta: 0.00 },  o: { bid_ar: 0.12, bal_w: 0.10, bid_xi: 0.08 } }
};

function defaultState() {
  const roster = [
    ["c_fleming",  "Stephen Fleming",   "spin_architect",   88, 91, "CSK", 78],
    ["c_mahela",   "Mahela Jayawardene","pace_blitz",       89, 89, "MI",  80],
    ["c_flower",   "Andy Flower",       "star_hunter",      86, 87, "RCB", 74],
    ["c_gambhir",  "Gautam Gambhir",    "spin_architect",   87, 90, "KKR", 78],
    ["c_vettori",  "Daniel Vettori",    "pace_blitz",       85, 86, "SRH", 72],
    ["c_nehra",    "Ashish Nehra",      "balanced_builder", 88, 89, "GT",  76],
    ["c_sanga",    "Kumar Sangakkara",  "moneyball",        89, 86, "RR",  74],
    ["c_badani",   "Hemang Badani",     "balanced_builder", 83, 84, "DC",  64],
    ["c_ponting",  "Ricky Ponting",     "star_hunter",      86, 88, "PBKS",75],
    ["c_langer",   "Justin Langer",     "spin_architect",   84, 85, "LSG", 68],
    ["c_moody",    "Tom Moody",         "moneyball",        86, 84, null,  62],
    ["c_bayliss",  "Trevor Bayliss",    "pace_blitz",       84, 85, null,  60],
    ["c_kirsten",  "Gary Kirsten",      "balanced_builder", 87, 88, null,  70],
    ["c_hess",     "Mike Hesson",       "moneyball",        88, 85, null,  68]
  ];
  const coaches = {};
  for (const [id, name, style, aucSkill, matchSkill, team, value] of roster) {
    const st = STYLES[style] || STYLES.balanced_builder;
    coaches[id] = {
      id, name, style, aucSkill, matchSkill, team, value,
      auc: { ...st.auc },
      o: { ...st.o },
      loyal: [],
      stats: { seasons: 0, p: 0, w: 0, playoffs: 0, titles: 0, lastScore: 70, hotSeat: false }
    };
  }
  const owners = {};
  for (const k of Object.keys(HOME_PITCH)) {
    const c = Object.values(coaches).find(x => x.team === k);
    owners[k] = {
      team: k,
      homePitch: HOME_PITCH[k],
      tokens: 100,
      coachId: c ? c.id : null,
      scoutingBoost: 0,
      staff: { bat: 0, bowl: 0, fld: 0, str: 0 },
      maxSlots: 2,
      training: []
    };
  }
  return { season: 0, coaches, owners, playerDev: {}, news: [], at: Date.now() };
}

let ST = defaultState(), dbRef = null, FR_REF = {};
function setFranchiseRosters(fr) { if (fr && typeof fr === "object") FR_REF = fr; }
function getTeamSquad(teamKey, r) {
  const s = r && r.s;
  const T = s && s.teams && s.teams[teamKey];
  if (T && Array.isArray(T.sq) && T.sq.length) return { sq: T.sq, src: "Live Room" };
  const ow = ensureOwner(teamKey);
  if (Array.isArray(ow.roster) && ow.roster.length) return { sq: ow.roster, src: "Assigned" };
  if (Array.isArray(ow.lastSq) && ow.lastSq.length) return { sq: ow.lastSq, src: "Last Tourney" };
  if (FR_REF && Array.isArray(FR_REF[teamKey]) && FR_REF[teamKey].length) return { sq: FR_REF[teamKey], src: "IPL Roster" };
  return { sq: [], src: "Empty" };
}

function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (j && j.coaches && j.owners) ST = j;
  } catch (e) {}
}
load();

function persist() {
  ST.at = Date.now();
  try { fs.writeFileSync(FILE, JSON.stringify(ST)); } catch (e) {}
  if (dbRef) dbRef.putDoc({ _id: "coaches", type: "coaches", at: ST.at, data: ST }).catch(() => {});
}

async function syncFromDB() {
  if (!dbRef || (dbRef.status && dbRef.status().state !== "on")) return false;
  try {
    const d = await dbRef.getDoc("coaches");
    if (d && d.data && d.data.coaches) {
      const remoteAt = d.at || d.data.at || 0;
      const localAt = ST.at || 0;
      if (remoteAt > localAt || (d.data.season || 0) > (ST.season || 0)) {
        ST = d.data;
        if (!ST.at && remoteAt) ST.at = remoteAt;
        // One-time cleanup: clear old dummy [0,1,2,3] loyal lists from non-CSK coaches
        for (const [tk, ow] of Object.entries(ST.owners || {})) {
          const cc = ow && ow.coachId && ST.coaches && ST.coaches[ow.coachId];
          if (cc && tk !== "CSK" && Array.isArray(cc.loyal) && cc.loyal.length >= 4 && cc.loyal[0] === 0 && cc.loyal[1] === 1 && cc.loyal[2] === 2 && cc.loyal[3] === 3) {
            cc.loyal = [];
          }
        }
        try { fs.writeFileSync(FILE, JSON.stringify(ST)); } catch (e) {}
        return true;
      }
    }
  } catch (e) {}
  return false;
}

function attachDB(DB) {
  dbRef = DB;
  if (!DB) return;
  (async () => {
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 4000));
      if (DB.status && DB.status().state !== "on") continue;
      await syncFromDB();
      break;
    }
  })();
}

/* v614: every team has all four specialist coaches (batting, bowling, fielding, strength) from the first ball of each season */
const STAFF4 = ["bat", "bowl", "fld", "str"];
function fullStaff(ow) {
  ow.staff = { bat: 1, bowl: 1, fld: 1, str: 1 }; ow.four = 1;
  ow.staffProfiles = ow.staffProfiles || {};
  return ow;
}
function fillAllStaff() {
  const all = Object.keys(HOME_PITCH), fresh = all.filter(k => !ST.owners[k] || !ST.owners[k].four);
  for (const k of all) ensureOwner(k);
  for (const k of all) { const ow = ST.owners[k]; for (const r of STAFF4) if (ow.staff[r] && !SPECIALIST_PROFILES[ow.staffProfiles[r]]) ow.staffProfiles[r] = defaultStaffProfileFor(k, r); }
  return fresh.length;
}
function ensureOwner(teamKey) {
  const tr = OWNER_TRAITS[teamKey] || { archetype: "Balanced Owner", patience: 0.60, starBias: 0.0, devSpend: 0.70, pushAgg: 0.08 };
  if (!ST.owners[teamKey]) {
    ST.owners[teamKey] = {
      team: teamKey,
      homePitch: HOME_PITCH[teamKey] || "bal",
      tokens: 100,
      coachId: null,
      scoutingBoost: 0,
      staff: { bat: 0, bowl: 0, fld: 0, str: 0 },
      archetype: tr.archetype,
      patience: tr.patience,
      starBias: tr.starBias,
      devSpend: tr.devSpend,
      pushAgg: tr.pushAgg
    };
  } else {
    const ow = ST.owners[teamKey];
    if (!ow.archetype) ow.archetype = tr.archetype;
    if (ow.patience == null) ow.patience = tr.patience;
    if (ow.starBias == null) ow.starBias = tr.starBias;
    if (ow.devSpend == null) ow.devSpend = tr.devSpend;
    if (ow.pushAgg == null) ow.pushAgg = tr.pushAgg;
  }
  if (!ST.owners[teamKey].four) fullStaff(ST.owners[teamKey]);
  if (!ST.owners[teamKey].staffProfiles) ST.owners[teamKey].staffProfiles = {};
  return ST.owners[teamKey];
}

function getCoachForTeam(teamKey) {
  const ow = ST.owners[teamKey];
  if (!ow || !ow.coachId) return null;
  return ST.coaches[ow.coachId] || null;
}

function getCoachOffsets(teamKey) {
  const c = getCoachForTeam(teamKey);
  return (c && c.o) ? c.o : {};
}

function fitScore(teamKey, coach) {
  if (!coach) return 0;
  const ow = ensureOwner(teamKey);
  const st = STYLES[coach.style] || STYLES.balanced_builder;
  let score = 45;
  // Home pitch identity match
  if (st.pitchPref.includes(ow.homePitch)) score += 22;
  else if (ow.homePitch === "bal") score += 12;
  // Skill quality (Auction + Match)
  score += (coach.aucSkill - 80) * 0.9 + (coach.matchSkill - 80) * 0.9;
  // Proven track record bonus
  if (coach.stats && coach.stats.p >= 4) {
    const wr = coach.stats.w / coach.stats.p;
    score += clamp((wr - 0.5) * 28, -10, 14);
  }
  if (coach.stats && coach.stats.titles > 0) score += Math.min(8, coach.stats.titles * 4);
  return Math.round(clamp(score, 10, 99));
}

/* Auction control hook for ai.js: returns { mul, ceilDelta } for teamKey bidding on player i */
function auctionMul(teamKey, playerIdx, P, isSpin, isPace) {
  const c = getCoachForTeam(teamKey);
  if (!c || !P || !P[playerIdx]) return { mul: 1, ceilDelta: 0 };
  const p = P[playerIdx], role = p[1], rating = p[3] || 75;
  const a = c.auc || STYLES.balanced_builder.auc;
  let mul = 1.0;
  if (rating >= 90) mul *= a.starMul || 1;
  if (isSpin) mul *= a.spinMul || 1;
  else if (isPace) mul *= a.paceMul || 1;
  if (role === "AR") mul *= a.arMul || 1;
  // Former-player loyalty reunion preference (+6%)
  if (Array.isArray(c.loyal) && c.loyal.includes(playerIdx)) mul *= 1.06;
  // Owner personality override on 90+ marquee stars + Scouting boost
  const ow = ensureOwner(teamKey);
  if (rating >= 90 && ow.starBias) mul *= (1 + clamp(ow.starBias, -0.08, 0.12));
  if (ow.scoutingBoost > 0 && rating >= 84) mul *= 1.04;
  const pd = ST.playerDev && ST.playerDev[playerIdx];
  if (pd && pd.priceMul && pd.priceMul > 1) mul *= clamp(pd.priceMul, 1.0, 1.38);
  const aucEdge = 1 + clamp(((c.aucSkill || 85) - 85) * 0.004, -0.03, 0.04);
  mul *= aucEdge;
  const ceilDelta = (a.ceilDelta || 0) + (rating >= 90 && ow.starBias > 0 ? ow.starBias * 0.8 : 0);
  return { mul: clamp(mul, 0.82, 1.50), ceilDelta: r2(ceilDelta), ownerPush: ow.pushAgg || 0.08 };
}

/* End-of-season Owner AI Review (0-100) + Token Negotiation Market + Free-Agent Evolution */
function reviewAndNegotiate(table, champ, res, teams, resMap) {
  // Only run full Owner Review & Coach firings after a real tournament (>= 4 teams and >= 3 matches played), never a 1-match Quick/VS game
  if (!Array.isArray(table) || table.length < 4 || !table.some(x => (x.p || 0) >= 3)) return [];
  ST.season = (ST.season || 0) + 1;
  const seasonTag = `S${ST.season}`;
  const events = [];
  const totalTeams = table.length;
  const rankOf = {};
  table.forEach((row, idx) => { rankOf[row.k] = idx + 1; });

  const firingQueue = [];
  const hotSeatQueue = [];

  // 1. Owner Review per franchise
  for (const row of table) {
    const k = row.k;
    const isHuman = teams && teams[k] && !teams[k].ai;
    const ow = ensureOwner(k);
    ow.scoutingBoost = 0; // reset 1-season perk
    fullStaff(ow); // a new season: all four specialist coaches are there again
    const rank = rankOf[k] || totalTeams;
    const playoff = rank <= Math.min(4, Math.ceil(totalTeams / 2));
    const isChamp = champ === k;

    // Award seasonal tokens (+25 base, +20 rebuild bonus for bottom-3, cap 200)
    const bottom3 = rank > Math.max(1, totalTeams - 3);
    ow.tokens = Math.min(200, (ow.tokens || 100) + 15 + (rank <= 3 ? 5 : 0) + (bottom3 && (ow.tokens || 0) < 45 ? 15 : 0) + (isChamp ? 25 : 0));

    const coach = getCoachForTeam(k);
    if (!coach) continue;

    // Match stats
    const p = Math.max(1, row.p || 0), w = row.w || 0, wr = w / p;
    const nrr = Number(row.nrr || 0);

    // Score component 1: Results (45 pts)
    const resPts = clamp(wr * 34 + (playoff ? 7 : 0) + (isChamp ? 6 : 0) + clamp(nrr * 2.5, -4, 4), 0, 45);

    // Score component 2: True Auction ROI (30 pts) — squad depth, purse efficiency + light win efficiency
    let aucPts = 18;
    const T = teams && teams[k];
    if (T && Array.isArray(T.sq) && T.sq.length >= 11) {
      const spent = clamp(120 - (T.purse || 0), 30, 120);
      const spentFrac = spent / 120;
      const depthBonus = T.sq.length >= 16 ? 5 : T.sq.length >= 14 ? 3 : 1;
      const effBonus = clamp((wr / Math.max(0.55, spentFrac)) * 10, 0, 12);
      const purseDisc = (spentFrac >= 0.72 && spentFrac <= 0.99) ? 4 : 1.5;
      aucPts = clamp(9 + depthBonus + effBonus + purseDisc, 6, 30);
    }

    // Score component 3: Tactical & Home-Pitch Fit (25 pts)
    const fSc = fitScore(k, coach);
    const tacPts = clamp((fSc / 100) * 15 + clamp(wr * 12, 0, 10), 4, 25);

    const reviewScore = Math.round(clamp(resPts + aucPts + tacPts, 10, 99));

    // Update coach career stats, dynamic matchSkill/aucSkill progression & market value
    coach.stats.seasons++;
    coach.stats.p += p;
    coach.stats.w += w;
    if (playoff) coach.stats.playoffs++;
    if (isChamp) coach.stats.titles++;
    coach.stats.lastScore = reviewScore;
    coach.stats.lastAucRoi = Math.round(aucPts);
    if (isChamp) {
      coach.matchSkill = clamp((coach.matchSkill || 85) + 2, 72, 98);
      coach.aucSkill = clamp((coach.aucSkill || 85) + 1, 72, 98);
    } else if (reviewScore >= 75) {
      coach.matchSkill = clamp((coach.matchSkill || 85) + 1, 72, 98);
    } else if (reviewScore < 45) {
      coach.matchSkill = clamp((coach.matchSkill || 85) - 1, 72, 98);
    }
    coach.value = Math.round(clamp(coach.value + (reviewScore >= 72 ? 6 : reviewScore < 50 ? -8 : -2) + (isChamp ? 10 : 0), 25, 115));

    // Record unique loyal players from real squad (never dummy [0,1,2,3] and avoid duplicating another coach's favs)
    if ((playoff || isChamp) && T && Array.isArray(T.sq) && T.sq.length >= 4) {
      const isDummy = T.sq[0] === 0 && T.sq[1] === 1 && T.sq[2] === 2 && T.sq[3] === 3 && k !== "CSK";
      if (!isDummy) {
        const taken = new Set();
        for (const oc of Object.values(ST.coaches)) {
          if (oc && oc.id !== coach.id && Array.isArray(oc.loyal)) oc.loyal.forEach(x => taken.add(x));
        }
        const uniq = T.sq.filter(id => !taken.has(id));
        const pick = (uniq.length >= 4 ? uniq : uniq.concat(T.sq.filter(id => !uniq.includes(id)))).slice(0, 4);
        if (pick.length) coach.loyal = pick;
      }
    }

    if (isHuman) {
      // Human team owner decides manually — just log the performance grade
      events.push(`${seasonTag} ${k} (Human Owner): Coach ${coach.name} graded ${reviewScore}/100 (${w}W/${p}M).`);
      continue;
    }

    // CPU Owner Decision driven by Owner Patience personality
    const pat = ow.patience != null ? ow.patience : 0.60;
    const retainCut = Math.round(76 - pat * 14);      // Patient(0.88)->64, Impatient(0.30)->72
    const fireCut   = Math.round(54 - pat * 18);      // Patient(0.88)->38, Impatient(0.30)->49
    const hotFire   = Math.round(66 - pat * 18);      // Patient(0.88)->50, Impatient(0.30)->61

    if (reviewScore >= retainCut) {
      coach.stats.hotSeat = false;
      if (ow.tokens >= 10) { ow.tokens -= 10; }
      events.push(`${seasonTag} ${k} (${ow.archetype}) RETAINED ${coach.name} (-10 T · review ${reviewScore}/100, ROI ${Math.round(aucPts)}/30, value ${coach.value} T).`);
    } else if (reviewScore < fireCut || (coach.stats.hotSeat && reviewScore < hotFire)) {
      coach.stats.hotSeat = false;
      coach.team = null;
      ow.coachId = null;
      firingQueue.push(k);
      events.push(`${seasonTag} ${k} (${ow.archetype}) FIRED ${coach.name} (review ${reviewScore}/100 < ${coach.stats.hotSeat ? hotFire : fireCut}) — entering Coach Market with ${ow.tokens} Tokens.`);
    } else {
      coach.stats.hotSeat = true;
      hotSeatQueue.push(k);
      events.push(`${seasonTag} ${k} (${ow.archetype}) put ${coach.name} on the HOT SEAT (review ${reviewScore}/100).`);
    }

    // Active CPU Owner Token & Specialist Staff Spending (based on devSpend propensity)
    const devProp = ow.devSpend != null ? ow.devSpend : 0.70;
    const staffReserve = Math.round(85 - devProp * 35); // High devSpend(0.90)->54 T floor; low(0.55)->66 T floor
    if (ow.tokens >= staffReserve + 20) {
      const stylePref = coach.style === "spin_architect" ? ["bowl", "fld"]
        : coach.style === "pace_blitz" ? ["bowl", "bat"]
        : coach.style === "moneyball" ? ["str", "fld"]
        : coach.style === "star_hunter" ? ["bat", "str"]
        : ["bat", "bowl"];
      let hired = [];
      for (const sRole of stylePref) {
        if (ow.tokens >= staffReserve + 20 && !(ow.staff && ow.staff[sRole])) {
          ow.tokens -= 20;
          ow.staff[sRole] = 1;
          hired.push(sRole.toUpperCase());
        }
      }
      if (hired.length) {
        events.push(`${seasonTag} ${k} Owner hired specialist staff (${hired.join("+")}, -${hired.length * 20} T).`);
      }
    }
    if (ow.tokens >= staffReserve + 25 && !ow.scoutingBoost && devProp >= 0.65) {
      ow.tokens -= 25;
      ow.scoutingBoost = 1;
      events.push(`${seasonTag} ${k} Owner bought a 1-season Scouting & Analytics boost (-25 T).`);
    }
  }

  // 2. Natural Selection: evolve ONLY unemployed/fired coaches toward top-2 active coaches
  const allCoaches = Object.values(ST.coaches);
  const top2 = allCoaches.filter(c => c.team).sort((a, b) => (b.stats.lastScore || 0) - (a.stats.lastScore || 0)).slice(0, 2);
  if (top2.length >= 1) {
    const keys = new Set();
    top2.forEach(c => Object.keys(c.o || {}).forEach(k => keys.add(k)));
    for (const fa of allCoaches.filter(c => !c.team)) {
      for (const k of keys) {
        const avgTop = top2.reduce((s, c) => s + ((c.o && c.o[k]) || 0), 0) / top2.length;
        fa.o[k] = r2(((fa.o && fa.o[k]) || 0) * 0.70 + avgTop * 0.30);
      }
    }
  }

  // 3. Owner-to-Owner Token Negotiations & Free-Agent Hiring for vacant teams
  for (const k of firingQueue) {
    const ow = ensureOwner(k);
    // Candidates: Free Agents + Hot-Seat coaches on other CPU teams (poachable for Tokens!)
    const freeAgents = allCoaches.filter(c => !c.team).map(c => ({ c, fit: fitScore(k, c), cost: Math.round(c.value * 0.6), poachFrom: null }));
    const poachable = allCoaches.filter(c => c.team && c.team !== k && !(teams && teams[c.team] && !teams[c.team].ai) && c.stats.hotSeat)
      .map(c => ({ c, fit: fitScore(k, c), cost: Math.round(c.value * 0.9), poachFrom: c.team }));

    const candidates = freeAgents.concat(poachable)
      .filter(x => x.cost <= ow.tokens && x.fit >= 55)
      .sort((a, b) => (b.fit - a.fit) || (a.cost - b.cost));

    let chosen = candidates[0];
    if (!chosen) {
      // Fallback: hire highest-fit free agent within budget (or cheapest free agent)
      const faSorted = allCoaches.filter(c => !c.team).sort((a, b) => fitScore(k, b) - fitScore(k, a));
      if (faSorted[0]) chosen = { c: faSorted[0], fit: fitScore(k, faSorted[0]), cost: Math.min(ow.tokens, 20), poachFrom: null };
    }

    if (chosen) {
      const { c, fit, cost, poachFrom } = chosen;
      if (poachFrom) {
        const seller = ensureOwner(poachFrom);
        const sellerFA = allCoaches.filter(x => !x.team && x.id !== c.id).sort((a, b) => fitScore(poachFrom, b) - fitScore(poachFrom, a))[0];
        if (sellerFA) {
          ow.tokens = Math.max(0, ow.tokens - cost);
          seller.tokens = Math.min(200, seller.tokens + cost);
          c.team = k; c.stats.hotSeat = false; ow.coachId = c.id;
          sellerFA.team = poachFrom; sellerFA.stats.hotSeat = false; seller.coachId = sellerFA.id;
          events.push(`${seasonTag} NEGOTIATION: ${k} poached ${c.name} (fit ${fit}%) from ${poachFrom} for ${cost} Tokens; ${poachFrom} signed ${sellerFA.name}.`);
          continue;
        }
      }
      ow.tokens = Math.max(0, ow.tokens - cost);
      c.team = k; c.stats.hotSeat = false; ow.coachId = c.id;
      events.push(`${seasonTag} HIRED: ${k} signed Free Agent ${c.name} (${STYLES[c.style].label}, fit ${fit}%) for ${cost} Tokens.`);
    }
  }

  ST.news = (ST.news || []).concat(events).slice(-40);
  persist();
  return events;
}

function hireCoachForHuman(teamKey, coachId) {
  if (!teamKey || !coachId) return { ok: false, err: "Pick your team first" };
  const ow = ensureOwner(teamKey), c = ST.coaches[coachId];
  if (!c) return { ok: false, err: "Coach not found" };
  if (c.team === teamKey) return { ok: false, err: `${c.name} is already coaching ${teamKey}` };
  if (c.team && c.team !== teamKey) return { ok: false, err: `${c.name} is currently coaching ${c.team}` };
  const cost = Math.round(c.value * 0.6);
  if (ow.tokens < cost) return { ok: false, err: `Need ${cost} Tokens (have ${ow.tokens})` };
  const prev = getCoachForTeam(teamKey);
  if (prev && prev.id !== c.id) prev.team = null;
  ow.tokens -= cost;
  c.team = teamKey; ow.coachId = c.id;
  ST.news.push(`Human Owner ${teamKey} hired ${c.name} for ${cost} Tokens.`);
  persist();
  return { ok: true, coach: c, tokens: ow.tokens };
}

function snapshot() {
  return {
    season: ST.season || 0,
    owners: Object.values(ST.owners).map(o => {
      const c = o.coachId ? ST.coaches[o.coachId] : null;
      return {
        team: o.team, homePitch: o.homePitch, tokens: o.tokens, scoutingBoost: o.scoutingBoost || 0,
        coach: c ? { id: c.id, name: c.name, style: (STYLES[c.style] || {}).label || c.style, aucSkill: c.aucSkill, matchSkill: c.matchSkill, value: c.value, fit: fitScore(o.team, c), hotSeat: !!(c.stats && c.stats.hotSeat), lastScore: c.stats ? c.stats.lastScore : 70, titles: c.stats ? c.stats.titles : 0 } : null
      };
    }),
    freeAgents: Object.values(ST.coaches).filter(c => !c.team).map(c => ({
      id: c.id, name: c.name, style: (STYLES[c.style] || {}).label || c.style, aucSkill: c.aucSkill, matchSkill: c.matchSkill, value: c.value
    })),
    news: (ST.news || []).slice(-15)
  };
}


/* Coach AI Tactical Directive: lets the Head Coach steer Specialist BatAI & BowlAI without overriding learned safety */
function coachDirective(teamKey) {
  const c = getCoachForTeam(teamKey);
  if (!c) return { style: "balanced_builder", skill: 85, bat: { def: 0, neu: 0, agg: 0, hard: 0 }, bowl: {}, field: { att: 0, bal: 0, def: 0, death: 0 }, spinBias: 0, paceBias: 0 };
  const s = c.style;
  const skill = c.matchSkill || 85;
  const sk = clamp(1 + (skill - 85) * 0.03, 0.85, 1.25);
  const scaleObj = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r2(v * sk)]));
  const raw = s === "pace_blitz"
    ? { bat: { def: -0.02, neu: -0.01, agg: 0.02, hard: 0.03 }, bowl: { york: 0.03, slow: 0.02, bounce: 0.02 }, field: { att: 0.02, bal: 0, def: -0.01, death: 0.01 }, spinBias: -0.005, paceBias: 0.011 }
    : s === "spin_architect"
    ? { bat: { def: 0.00, neu: 0.02, agg: 0.01, hard: -0.01 }, bowl: { flight: 0.03, googly: 0.03, arm: 0.02 }, field: { att: 0.01, bal: 0.01, def: 0, death: 0 }, spinBias: 0.011, paceBias: -0.004 }
    : s === "star_hunter"
    ? { bat: { def: -0.02, neu: 0.00, agg: 0.02, hard: 0.03 }, bowl: { york: 0.02, bounce: 0.02 }, field: { att: 0.02, bal: 0, def: -0.01, death: 0.01 }, spinBias: 0, paceBias: 0.005 }
    : s === "moneyball"
    ? { bat: { def: 0.01, neu: 0.02, agg: 0.02, hard: -0.02 }, bowl: { good: 0.02, slow: 0.03, stock: 0.02 }, field: { att: -0.01, bal: 0.01, def: 0.02, death: 0.01 }, spinBias: 0.003, paceBias: 0.002 }
    : { bat: { def: 0, neu: 0.01, agg: 0.02, hard: 0.01 }, bowl: { good: 0.01, slow: 0.02, arm: 0.01 }, field: { att: 0, bal: 0.01, def: 0.01, death: 0 }, spinBias: 0, paceBias: 0 };
  const outBat = scaleObj(raw.bat);
  const outBowl = scaleObj(raw.bowl);
  const actStaff = getActiveStaffProfiles(teamKey);
  if (actStaff.bat && actStaff.bat.dirBat) {
    for (const [k, v] of Object.entries(actStaff.bat.dirBat)) outBat[k] = r2((outBat[k] || 0) + v);
  }
  if (actStaff.bowl && actStaff.bowl.dirBowl) {
    for (const [k, v] of Object.entries(actStaff.bowl.dirBowl)) outBowl[k] = r2((outBowl[k] || 0) + v);
  }
  return {
    style: s,
    name: c.name, /* v552: shown in the coach talk */
    skill,
    bat: outBat,
    bowl: outBowl,
    field: scaleObj(raw.field),
    spinBias: Math.round((raw.spinBias + (actStaff.bowl && actStaff.bowl.fx && actStaff.bowl.fx.spinSpec ? 0.004 : 0)) * sk * 1000) / 1000,
    paceBias: Math.round((raw.paceBias + (actStaff.bowl && actStaff.bowl.fx && (actStaff.bowl.fx.swingSpec || actStaff.bowl.fx.deathSpec) ? 0.004 : 0)) * sk * 1000) / 1000,
    activeStaff: Object.values(actStaff).map(p => ({ id: p.id, role: p.role, name: p.name, icon: p.icon, rating: p.rating, specialty: p.specialty }))
  };
}


function ensurePlayerDev(idx) {
  ST.playerDev = ST.playerDev || {};
  if (!ST.playerDev[idx]) {
    ST.playerDev[idx] = {
      ratingGain: 0, motivation: 72, breakout: false, priceMul: 1.0,
      curedWeak: false, drills: { power_hitting: 0, spin_reading: 0, yorker_accuracy: 0, slower_ball: 0 },
      lastNote: ""
    };
  }
  return ST.playerDev[idx];
}

function assignTraining(teamKey, slotIdx, playerIdx, drill, squadOpt) {
  const ow = ensureOwner(teamKey);
  ow.maxSlots = ow.maxSlots || 2;
  ow.training = ow.training || [];
  if (!DRILLS[drill]) return { ok: false, err: "Invalid drill" };
  const si = Math.max(0, Math.min(ow.maxSlots - 1, Number(slotIdx) || 0));
  const pi = Number(playerIdx);
  if (!Number.isFinite(pi) || pi < 0 || pi >= 1000) return { ok: false, err: "Invalid player" };
  if (Array.isArray(squadOpt) && squadOpt.length && !squadOpt.includes(pi)) {
    return { ok: false, err: "Player is not in your squad" };
  }
  const dup = ow.training.findIndex((sl, idx) => idx !== si && sl && sl.playerIdx === pi);
  if (dup >= 0) return { ok: false, err: "Player is already assigned to another training slot" };
  ow.training[si] = { playerIdx: pi, drill, progress: 0 };
  const pd = ensurePlayerDev(pi);
  const curSeason = ST.season || 0;
  if (pd._motSeason !== curSeason) { // v458: cap free motivation boost to once per player per season
    pd.motivation = Math.min(98, (pd.motivation || 72) + 6);
    pd._motSeason = curSeason;
  }
  pd.lastNote = `Assigned to ${DRILLS[drill].label} camp`;
  persist();
  return { ok: true, training: ow.training };
}

function buyExtraSlot(teamKey) {
  const ow = ensureOwner(teamKey);
  ow.maxSlots = ow.maxSlots || 2;
  if (ow.maxSlots >= 3) return { ok: false, err: "Already at max 3 training slots" };
  if ((ow.tokens || 0) < 20) return { ok: false, err: "Need 20 Tokens (have " + (ow.tokens || 0) + ")" };
  ow.tokens -= 20;
  ow.maxSlots = 3;
  ST.news.push(`${teamKey} spent 20 Tokens to unlock a 3rd High-Performance Training Slot.`);
  persist();
  return { ok: true, maxSlots: ow.maxSlots, tokens: ow.tokens };
}

/* Auto-run Coach Training Camp progress + Breakout Youngster Pricing + Motivation update after a season */
function processPlayerGrowth(teams, P, isYoungFn, seasonStats) {
  if (!teams || !P) return [];
  const notes = [];
  const stats = seasonStats || {};
  for (const k of Object.keys(teams)) {
    const T = teams[k]; if (!T || !Array.isArray(T.sq)) continue;
    const ow = ensureOwner(k);
    ow.maxSlots = ow.maxSlots || 2;
    ow.training = ow.training || [];
    const coach = getCoachForTeam(k);
    // Auto-fill empty training slots for CPU teams (prefer young players matching coach specialty)
    if (T.ai && ow.training.filter(Boolean).length < ow.maxSlots) {
      const usedP = new Set(ow.training.filter(Boolean).map(x => x.playerIdx));
      const cands = T.sq.filter(i => P[i] && !usedP.has(i))
        .sort((a, b) => ((isYoungFn && isYoungFn(b) ? 20 : 0) + (P[b][3] || 70)) - ((isYoungFn && isYoungFn(a) ? 20 : 0) + (P[a][3] || 70)));
      for (let s = 0; s < ow.maxSlots && cands.length; s++) {
        if (ow.training[s]) continue;
        const pi = cands.shift(), role = P[pi][1];
        const drill = role === "BOWL" ? (coach && coach.style === "spin_architect" ? "slower_ball" : "yorker_accuracy")
          : (coach && coach.style === "spin_architect" ? "spin_reading" : "power_hitting");
        ow.training[s] = { playerIdx: pi, drill, progress: 0 };
      }
    }
    // Apply training progress
    for (const slot of ow.training) {
      if (!slot || !P[slot.playerIdx]) continue;
      const pi = slot.playerIdx, pd = ensurePlayerDev(pi);
      const young = isYoungFn ? !!isYoungFn(pi) : false;
      const st = stats[pi] || { m: 3, r: 0, w: 0 };
      const specMatch = coach && DRILLS[slot.drill] && DRILLS[slot.drill].matchStyles.includes(coach.style);
      const playFactor = (st.m || 0) >= 2 ? 1.0 : 0.35;
      const motFactor = (pd.motivation || 72) >= 80 ? 1.25 : (pd.motivation || 72) <= 45 ? 0.75 : 1.0;
      const stf = ow.staff || {};
      const isBatDrill = slot.drill === "power_hitting" || slot.drill === "spin_reading";
      const isBowlDrill = slot.drill === "yorker_accuracy" || slot.drill === "slower_ball";
      const staffMul = (isBatDrill && stf.bat) || (isBowlDrill && stf.bowl) ? 1.25 : 1.0;
      const gain = Math.round((young ? 38 : 22) * (specMatch ? 1.25 : 1.0) * staffMul * playFactor * motFactor);
      slot.progress = Math.min(100, (slot.progress || 0) + gain);
      pd.motivation = clamp((pd.motivation || 72) + 5, 25, 98);
      if (slot.progress >= 100) {
        slot.progress = 0;
        if (slot.drill === "weakness_rehab") {
          pd.curedWeak = true;
          pd.lastNote = `Cured weakness under ${coach ? coach.name : "Coach"}`;
          notes.push(`🏋️ ${P[pi][0]} (${k}) completed Weakness Rehab under ${coach ? coach.name : "Coach"}!`);
        } else {
          pd.drills[slot.drill] = Math.min(5, (pd.drills[slot.drill] || 0) + 1);
          const cap = young ? 5 : 2;
          if (pd.ratingGain < cap) pd.ratingGain += 1;
          pd.lastNote = `+1 ${DRILLS[slot.drill].label} (${coach ? coach.name : "Coach"})`;
          notes.push(`📈 ${P[pi][0]} (${k}) leveled up ${DRILLS[slot.drill].label} (+1) under ${coach ? coach.name : "Coach"}!`);
        }
      }
    }
    // CPU Token Spend AI (extra slot, intensive camp, specialist staff)
    if (T.ai) {
      ow.staff = ow.staff || { bat: 0, bowl: 0 };
      if ((ow.tokens || 0) >= 60 && ow.maxSlots < 3) {
        ow.tokens -= 20; ow.maxSlots = 3;
        notes.push(`🏗️ ${k} Owner spent 20 T to unlock a 3rd High-Performance training slot.`);
      }
      if ((ow.tokens || 0) >= 65 && !ow.staff.bat && !ow.staff.bowl) {
        const role = (coach && (coach.style === "pace_blitz" || coach.style === "balanced_builder")) ? "bowl" : "bat";
        ow.tokens -= 20; ow.staff[role] = 1;
        notes.push(`🧑‍🏫 ${k} hired a ${role === "bat" ? "Batting" : "Bowling"} Specialist (20 T).`);
      }
      if ((ow.tokens || 0) >= 50) {
        for (let si = 0; si < ow.training.length; si++) {
          const sl = ow.training[si];
          if (sl && P[sl.playerIdx] && sl.progress >= 35 && sl.progress < 100) {
            intensiveTrain(k, si, P, isYoungFn);
            break;
          }
        }
      }
    }
    // Breakout Youngster Pricing + Motivation check
    for (const pi of T.sq) {
      if (!P[pi]) continue;
      const pd = ensurePlayerDev(pi), st = stats[pi] || { m: 0, r: 0, w: 0 };
      const young = isYoungFn ? !!isYoungFn(pi) : false;
      if (young && (st.r >= 110 || st.w >= 6)) {
        pd.breakout = true;
        pd.priceMul = r2(Math.min(1.40, (pd.priceMul || 1.0) + 0.18));
        pd.motivation = clamp((pd.motivation || 72) + 12, 30, 99);
        pd.lastNote = `🔥 Breakout season (+${Math.round((pd.priceMul - 1) * 100)}% market value)`;
        notes.push(`🔥 BREAKOUT YOUNGSTER: ${P[pi][0]} (${k}) surged to ${Math.round((pd.priceMul - 1) * 100)}% higher market value!`);
      } else if ((st.m || 0) === 0 && (P[pi][3] || 70) >= 82) {
        pd.motivation = clamp((pd.motivation || 72) - 8, 25, 98);
        pd.lastNote = "Restless on bench (wants game time)";
      }
    }
  }
  if (notes.length) { ST.news = (ST.news || []).concat(notes).slice(-40); persist(); }
  return notes;
}

/* Complete hub snapshot for the public Coaches & Player Growth screen */

const STAFF_ROLES = {
  bat:  { label: "Batting Coach",           icon: "🏏", cost: 20, desc: "+2% boundary & timing, -2% wicket risk" },
  bowl: { label: "Bowling Coach",           icon: "🎯", cost: 20, desc: "+2% wicket-taking, -1.5% boundary concession" },
  fld:  { label: "Fielding Coach",          icon: "🧤", cost: 15, desc: "+3.5 team fielding, sharper catches & ground saves" },
  str:  { label: "Strength & Conditioning", icon: "💪", cost: 15, desc: "-25% bowler fatigue drain & late-innings stamina boost" }
};

/* Phase 6: 40 Original Fictional Specialist Coaching Staff Profiles (10 per Department for 10 Franchises)
   Zero real human names/likenesses — 100% original cricket specialist personas with unique league-wide hiring. */
const SPECIALIST_PROFILES = {
  // 🏏 10 Batting Coaches
  sp_bat_01: { id: "sp_bat_01", role: "bat", name: "Vikramaditya Nair", icon: "🏏", rating: 93, cost: 20, specialty: "Powerplay Blitz & Seam Attack", desc: "Supercharges overs 1–6 boundary intent and accelerates power_hitting drills (+32%).", fx: { batScale: 1.14, ppBat: true, wktProt: 0.984 }, drillBonus: { power_hitting: 1.32 }, dirBat: { agg: 0.006, hard: 0.006 } },
  sp_bat_02: { id: "sp_bat_02", role: "bat", name: "Alistair Vance", icon: "🏏", rating: 92, cost: 20, specialty: "Chase Composure & Strike Rotation", desc: "Cuts collapse risk in chases and boosts spin_reading drills (+30%).", fx: { batScale: 1.09, ppBat: false, wktProt: 0.966 }, drillBonus: { spin_reading: 1.30 }, dirBat: { neu: 0.007, def: 0.003 } },
  sp_bat_03: { id: "sp_bat_03", role: "bat", name: "Raghavendra Kulkarni", icon: "🏏", rating: 91, cost: 20, specialty: "Spin Mastery & Weakness Rehab", desc: "Builds middle-overs spin dominance and speeds up weakness_rehab (+35%).", fx: { batScale: 1.08, ppBat: false, wktProt: 0.972 }, drillBonus: { spin_reading: 1.25, weakness_rehab: 1.35 }, dirBat: { neu: 0.005, agg: 0.004 } },
  sp_bat_04: { id: "sp_bat_04", role: "bat", name: "Devon Holloway", icon: "🏏", rating: 90, cost: 20, specialty: "Death-Over Range Hitting", desc: "Maximizes overs 16–20 lofted hitting and power_hitting drills (+28%).", fx: { batScale: 1.12, ppBat: false, wktProt: 0.982 }, drillBonus: { power_hitting: 1.28 }, dirBat: { hard: 0.008, agg: 0.004 } },
  sp_bat_05: { id: "sp_bat_05", role: "bat", name: "Prashant Deshmukh", icon: "🏏", rating: 89, cost: 18, specialty: "360° Gap-Finding & Innovation", desc: "Unlocks creative scoring angles against pace & spin (+25% spin_reading).", fx: { batScale: 1.08, ppBat: true, wktProt: 0.978 }, drillBonus: { spin_reading: 1.25 }, dirBat: { agg: 0.006, neu: 0.003 } },
  sp_bat_06: { id: "sp_bat_06", role: "bat", name: "Callum Mercer", icon: "🏏", rating: 89, cost: 18, specialty: "Back-Foot Pace & Short-Ball Control", desc: "Tames express pace and bouncers while keeping wickets intact.", fx: { batScale: 1.07, ppBat: true, wktProt: 0.974 }, drillBonus: { power_hitting: 1.24, weakness_rehab: 1.25 }, dirBat: { agg: 0.005, def: 0.002 } },
  sp_bat_07: { id: "sp_bat_07", role: "bat", name: "Siddharth Menon", icon: "🏏", rating: 88, cost: 18, specialty: "Youth Strokeplay Mentor", desc: "Balanced batting polish with fast U-23 batting drill progression.", fx: { batScale: 1.06, ppBat: false, wktProt: 0.976 }, drillBonus: { power_hitting: 1.25, spin_reading: 1.25 }, dirBat: { neu: 0.005, agg: 0.004 } },
  sp_bat_08: { id: "sp_bat_08", role: "bat", name: "Toby Bradshaw", icon: "🏏", rating: 87, cost: 18, specialty: "Left-Right Matchup Tactician", desc: "Sharpens matchup targeting and boundary conversion in middle overs.", fx: { batScale: 1.07, ppBat: false, wktProt: 0.978 }, drillBonus: { spin_reading: 1.22 }, dirBat: { agg: 0.005, hard: 0.003 } },
  sp_bat_09: { id: "sp_bat_09", role: "bat", name: "Harishankar Rao", icon: "🏏", rating: 86, cost: 16, specialty: "Classic Timing & Low-Risk Foundations", desc: "High-percentage batting discipline that minimizes soft dismissals.", fx: { batScale: 1.05, ppBat: false, wktProt: 0.970 }, drillBonus: { weakness_rehab: 1.28 }, dirBat: { neu: 0.006, def: 0.004 } },
  sp_bat_10: { id: "sp_bat_10", role: "bat", name: "Keegan Thorne", icon: "🏏", rating: 86, cost: 16, specialty: "High-Tempo Opener Coach", desc: "Pushes aggressive Powerplay starts and fearless lofted drives.", fx: { batScale: 1.06, ppBat: true, wktProt: 0.985 }, drillBonus: { power_hitting: 1.24 }, dirBat: { agg: 0.006, hard: 0.004 } },

  // 🎯 10 Bowling Coaches
  sp_bowl_01: { id: "sp_bowl_01", role: "bowl", name: "Chamal Bandara", icon: "🎯", rating: 94, cost: 20, specialty: "Death Yorkers & Sling Execution", desc: "Supercharges death-over yorkers & slower balls (+35% yorker_accuracy).", fx: { bowlScale: 1.15, deathSpec: true, swingSpec: false, spinSpec: false }, drillBonus: { yorker_accuracy: 1.35 }, dirBowl: { york: 0.009, slow: 0.006 } },
  sp_bowl_02: { id: "sp_bowl_02", role: "bowl", name: "Hendrik van Dijk", icon: "🎯", rating: 93, cost: 20, specialty: "New-Ball Swing & Express Pace", desc: "Amplifies Powerplay seam/swing wicket-taking and hard-length pressure.", fx: { bowlScale: 1.13, deathSpec: false, swingSpec: true, spinSpec: false }, drillBonus: { yorker_accuracy: 1.28 }, dirBowl: { good: 0.008, bounce: 0.007 } },
  sp_bowl_03: { id: "sp_bowl_03", role: "bowl", name: "Nalin Jayasinghe", icon: "🎯", rating: 93, cost: 20, specialty: "Mystery Spin & Middle-Overs Choke", desc: "Sharpens spin bite, googlies & middle-overs control (+32% slower_ball).", fx: { bowlScale: 1.14, deathSpec: false, swingSpec: false, spinSpec: true }, drillBonus: { slower_ball: 1.32 }, dirBowl: { googly: 0.009, flight: 0.007, arm: 0.006 } },
  sp_bowl_04: { id: "sp_bowl_04", role: "bowl", name: "Irfan Qureshi", icon: "🎯", rating: 91, cost: 20, specialty: "Left-Arm Seam & Cutter Craft", desc: "Refines off-cutters, wide yorkers, and angle variation across phases.", fx: { bowlScale: 1.11, deathSpec: true, swingSpec: true, spinSpec: false }, drillBonus: { slower_ball: 1.28 }, dirBowl: { slow: 0.008, wide: 0.006 } },
  sp_bowl_05: { id: "sp_bowl_05", role: "bowl", name: "Grant Whitaker", icon: "🎯", rating: 90, cost: 18, specialty: "Hit-the-Deck & Bouncer Strategy", desc: "Builds intimidating hard-length pace plans and short-ball traps.", fx: { bowlScale: 1.10, deathSpec: false, swingSpec: true, spinSpec: false }, drillBonus: { yorker_accuracy: 1.25 }, dirBowl: { bounce: 0.009, good: 0.006 } },
  sp_bowl_06: { id: "sp_bowl_06", role: "bowl", name: "Subramanian Iyer", icon: "🎯", rating: 90, cost: 18, specialty: "Wrist-Spin Attack & Flight Control", desc: "Teaches brave flight, dip, and wicket-taking variations in overs 7–15.", fx: { bowlScale: 1.11, deathSpec: false, swingSpec: false, spinSpec: true }, drillBonus: { slower_ball: 1.28 }, dirBowl: { flight: 0.009, googly: 0.007 } },
  sp_bowl_07: { id: "sp_bowl_07", role: "bowl", name: "Kieran Gallagher", icon: "🎯", rating: 89, cost: 18, specialty: "Death-Overs Deception & Wide Lines", desc: "Limits death boundaries with disciplined wide-yorker and dipper plans.", fx: { bowlScale: 1.09, deathSpec: true, swingSpec: false, spinSpec: false }, drillBonus: { yorker_accuracy: 1.26, slower_ball: 1.24 }, dirBowl: { wide: 0.008, york: 0.007 } },
  sp_bowl_08: { id: "sp_bowl_08", role: "bowl", name: "Tariq Al-Mansoor", icon: "🎯", rating: 88, cost: 18, specialty: "Finger-Spin Economy & Arm-Ball", desc: "Locks down scoring rates with darting stump-to-stump control.", fx: { bowlScale: 1.08, deathSpec: false, swingSpec: false, spinSpec: true }, drillBonus: { slower_ball: 1.24 }, dirBowl: { arm: 0.009, stock: 0.006 } },
  sp_bowl_09: { id: "sp_bowl_09", role: "bowl", name: "Balwinder Sandhu Jr.", icon: "🎯", rating: 87, cost: 16, specialty: "Seam Discipline & Dot-Ball Pressure", desc: "Builds relentless top-of-off consistency in Powerplay and middle overs.", fx: { bowlScale: 1.07, deathSpec: false, swingSpec: true, spinSpec: false }, drillBonus: { yorker_accuracy: 1.22 }, dirBowl: { good: 0.008, slow: 0.004 } },
  sp_bowl_10: { id: "sp_bowl_10", role: "bowl", name: "Marcus Pendelton", icon: "🎯", rating: 86, cost: 16, specialty: "All-Phase Bowling Analytics", desc: "Balanced pace & spin preparation with adaptive death-over match plans.", fx: { bowlScale: 1.07, deathSpec: true, swingSpec: false, spinSpec: false }, drillBonus: { slower_ball: 1.22 }, dirBowl: { slow: 0.006, good: 0.005 } },

  // 🧤 10 Fielding Coaches
  sp_fld_01: { id: "sp_fld_01", role: "fld", name: "Pieter Lindeman", icon: "🧤", rating: 95, cost: 15, specialty: "30-Yard Circle & Diving Saves", desc: "Elite boundary saves, diving stops inside the ring, and run-out pressure.", fx: { fldScale: 1.20, catchBonus: 1.06 } },
  sp_fld_02: { id: "sp_fld_02", role: "fld", name: "Karthikeya Varma", icon: "🧤", rating: 92, cost: 15, specialty: "High-Catching & Slip Cordon", desc: "Highest catch conversion under floodlights and fewer costly drops.", fx: { fldScale: 1.12, catchBonus: 1.16 } },
  sp_fld_03: { id: "sp_fld_03", role: "fld", name: "Lachlan McAllister", icon: "🧤", rating: 91, cost: 15, specialty: "Boundary Relay & Outfield Arm", desc: "Tighter boundary geometry, faster relay throws, and fewer overthrows.", fx: { fldScale: 1.14, catchBonus: 1.07 } },
  sp_fld_04: { id: "sp_fld_04", role: "fld", name: "Sandeep Chatterjee", icon: "🧤", rating: 90, cost: 15, specialty: "Direct-Hit & Inner-Ring Agility", desc: "Sharper pick-up-and-throw reflexes that choke quick singles.", fx: { fldScale: 1.13, catchBonus: 1.08 } },
  sp_fld_05: { id: "sp_fld_05", role: "fld", name: "Gareth Holbrook", icon: "🧤", rating: 89, cost: 14, specialty: "Wicketkeeping & Close-In Reflexes", desc: "Boosts stumping/edge conversion and slip-catching reliability.", fx: { fldScale: 1.09, catchBonus: 1.14 } },
  sp_fld_06: { id: "sp_fld_06", role: "fld", name: "Rohan Deshpande", icon: "🧤", rating: 89, cost: 14, specialty: "Rope-Tag & Six-Saving Drills", desc: "Specializes in athletic boundary-rope saves during death overs.", fx: { fldScale: 1.15, catchBonus: 1.05 } },
  sp_fld_07: { id: "sp_fld_07", role: "fld", name: "Tane Ngata", icon: "🧤", rating: 88, cost: 14, specialty: "Flat-Throw & Ground-Fielding Precision", desc: "Clean one-handed pickups and crisp throws to the keeper's gloves.", fx: { fldScale: 1.11, catchBonus: 1.07 } },
  sp_fld_08: { id: "sp_fld_08", role: "fld", name: "Arvind Subbiah", icon: "🧤", rating: 87, cost: 14, specialty: "Dew-Night Catching Specialist", desc: "Maintains safe hands in wet second-innings chases.", fx: { fldScale: 1.08, catchBonus: 1.12 } },
  sp_fld_09: { id: "sp_fld_09", role: "fld", name: "Bram Vermeer", icon: "🧤", rating: 86, cost: 13, specialty: "Athletic Sliding & Chase-Downs", desc: "Turns probable fours into twos with relentless outfield speed.", fx: { fldScale: 1.12, catchBonus: 1.04 } },
  sp_fld_10: { id: "sp_fld_10", role: "fld", name: "Nikhil Sengupta", icon: "🧤", rating: 85, cost: 13, specialty: "Complete Team Fielding Drills", desc: "Reliable all-round catching and ground-fielding uplift.", fx: { fldScale: 1.08, catchBonus: 1.06 } },

  // 💪 10 Strength & Conditioning Coaches
  sp_str_01: { id: "sp_str_01", role: "str", name: "Dr. Raghuveer Krishnan", icon: "💪", rating: 94, cost: 15, specialty: "Pace Workload & Recovery Architect", desc: "Cuts fast-bowler match fatigue drain by 32% and protects multi-game workload.", fx: { strDrainMul: 0.68, strLateScale: 1.08 } },
  sp_str_02: { id: "sp_str_02", role: "str", name: "Nathaniel Frost", icon: "💪", rating: 92, cost: 15, specialty: "Late-Innings Stamina & Explosive Power", desc: "Boosts overs 14–20 batting power retention (+22%) alongside -24% fatigue drain.", fx: { strDrainMul: 0.76, strLateScale: 1.22 } },
  sp_str_03: { id: "sp_str_03", role: "str", name: "Dr. Pranav Joshi", icon: "💪", rating: 91, cost: 15, specialty: "All-Format Conditioning & Injury Shield", desc: "Balanced -28% fatigue reduction and strong late-innings endurance.", fx: { strDrainMul: 0.72, strLateScale: 1.14 } },
  sp_str_04: { id: "sp_str_04", role: "str", name: "Mitchell Gallagher", icon: "💪", rating: 90, cost: 15, specialty: "Fast-Bowler Biomechanics & Durability", desc: "Keeps express pacers fresh through 4-over spells (-30% fatigue drain).", fx: { strDrainMul: 0.70, strLateScale: 1.08 } },
  sp_str_05: { id: "sp_str_05", role: "str", name: "Aaravindhan Swamy", icon: "💪", rating: 89, cost: 14, specialty: "Sprint Speed & Between-Wickets Conditioning", desc: "Sustains explosive running and late-innings power (+18% late stamina).", fx: { strDrainMul: 0.75, strLateScale: 1.18 } },
  sp_str_06: { id: "sp_str_06", role: "str", name: "Ewan McKenzie", icon: "💪", rating: 89, cost: 14, specialty: "Heat & Humidity Endurance Specialist", desc: "Prevents late-innings fade in grueling afternoon and dew-heavy fixtures.", fx: { strDrainMul: 0.73, strLateScale: 1.15 } },
  sp_str_07: { id: "sp_str_07", role: "str", name: "Devendra Patwardhan", icon: "💪", rating: 88, cost: 14, specialty: "Tournament Load Management", desc: "Smooths back-to-back match workload across long league schedules.", fx: { strDrainMul: 0.71, strLateScale: 1.10 } },
  sp_str_08: { id: "sp_str_08", role: "str", name: "Lucas Ferreira", icon: "💪", rating: 87, cost: 14, specialty: "Core Power & Bat-Speed Conditioning", desc: "Enhances death-over bat speed and clearing-the-rope stamina (+16%).", fx: { strDrainMul: 0.77, strLateScale: 1.16 } },
  sp_str_09: { id: "sp_str_09", role: "str", name: "Saurabh Mahajan", icon: "💪", rating: 86, cost: 13, specialty: "Agility & Recovery Mobility", desc: "Consistent -25% bowler energy savings and quick spell bounce-back.", fx: { strDrainMul: 0.75, strLateScale: 1.10 } },
  sp_str_10: { id: "sp_str_10", role: "str", name: "Owen Carmichael", icon: "💪", rating: 85, cost: 13, specialty: "Baseline Athletic Conditioning", desc: "Dependable all-squad fitness and -24% fatigue drain.", fx: { strDrainMul: 0.76, strLateScale: 1.08 } }
};

function getTakenStaffIds(excludeTeam) {
  const taken = new Set();
  for (const [tk, ow] of Object.entries(ST.owners || {})) {
    if (!ow || tk === excludeTeam) continue;
    const stf = ow.staff || {}, spMap = ow.staffProfiles || {};
    for (const r of ["bat", "bowl", "fld", "str"]) {
      if (stf[r] && spMap[r] && SPECIALIST_PROFILES[spMap[r]]) taken.add(spMap[r]);
    }
  }
  return taken;
}

function defaultStaffProfileFor(teamKey, role) {
  const taken = getTakenStaffIds(teamKey);
  const c = getCoachForTeam(teamKey);
  const st = c ? c.style : "balanced_builder";
  const rolePool = Object.values(SPECIALIST_PROFILES).filter(p => p.role === role);
  const teamOrder = ["CSK", "MI", "RCB", "KKR", "SRH", "GT", "RR", "DC", "PBKS", "LSG"];
  const tIdx = Math.max(0, teamOrder.indexOf(teamKey));
  // Prefer a style-aligned free agent first, then deterministic team-indexed unique slot
  const preferred = role === "bat"
    ? (st === "pace_blitz" || st === "star_hunter" ? "sp_bat_01" : st === "spin_architect" ? "sp_bat_03" : "sp_bat_02")
    : role === "bowl"
    ? (st === "spin_architect" ? "sp_bowl_03" : st === "pace_blitz" ? "sp_bowl_02" : "sp_bowl_01")
    : role === "fld"
    ? (st === "star_hunter" ? "sp_fld_01" : st === "moneyball" ? "sp_fld_02" : "sp_fld_03")
    : (st === "pace_blitz" ? "sp_str_01" : st === "star_hunter" ? "sp_str_02" : "sp_str_03");
  // v530: defaults that were never saved used to be invisible to other teams, so every team got the SAME preferred profile.
  // Hand out defaults league-wide in team order, each team taking the first free one (its preferred first).
  if (!defaultStaffProfileFor._busy) {
    defaultStaffProfileFor._busy = true;
    try {
      const used = new Set();
      for (const tk of teamOrder) { const o2 = ST.owners && ST.owners[tk]; const sp = o2 && o2.staffProfiles && o2.staffProfiles[role]; if (sp && SPECIALIST_PROFILES[sp]) used.add(sp); }
      for (const tk of teamOrder) {
        const o2 = ST.owners && ST.owners[tk]; if (!o2) continue;
        const sp = o2.staffProfiles && o2.staffProfiles[role];
        if (sp && SPECIALIST_PROFILES[sp]) { if (tk === teamKey) return sp; continue; }
        const pref = defaultStaffProfileFor._pref(tk, role);
        const k = Math.max(0, teamOrder.indexOf(tk));
        const pick = (!used.has(pref) && SPECIALIST_PROFILES[pref]) ? pref
          : ((rolePool[k % rolePool.length] && !used.has(rolePool[k % rolePool.length].id)) ? rolePool[k % rolePool.length].id
          : ((rolePool.find(p => !used.has(p.id)) || rolePool[0] || {}).id));
        if (pick) used.add(pick);
        if (tk === teamKey) return pick || null;
      }
    } finally { defaultStaffProfileFor._busy = false; }
  }
  if (!taken.has(preferred) && SPECIALIST_PROFILES[preferred]) return preferred;
  const indexed = rolePool[tIdx % rolePool.length];
  if (indexed && !taken.has(indexed.id)) return indexed.id;
  const free = rolePool.find(p => !taken.has(p.id));
  return free ? free.id : (rolePool[0] ? rolePool[0].id : null);
}

defaultStaffProfileFor._pref = function (teamKey, role) {
  const c = getCoachForTeam(teamKey); const st = c ? c.style : "balanced_builder";
  return role === "bat" ? (st === "pace_blitz" || st === "star_hunter" ? "sp_bat_01" : st === "spin_architect" ? "sp_bat_03" : "sp_bat_02")
    : role === "bowl" ? (st === "spin_architect" ? "sp_bowl_03" : st === "pace_blitz" ? "sp_bowl_02" : "sp_bowl_01")
    : role === "fld" ? (st === "star_hunter" ? "sp_fld_01" : st === "moneyball" ? "sp_fld_02" : "sp_fld_03")
    : (st === "pace_blitz" ? "sp_str_01" : st === "star_hunter" ? "sp_str_02" : "sp_str_03");
};

function getActiveStaffProfiles(teamKey) {
  const ow = ST.owners && ST.owners[teamKey];
  if (!ow) return {};
  const stf = Object.assign({ bat: 0, bowl: 0, fld: 0, str: 0 }, ow.staff || {});
  const spMap = ow.staffProfiles || {};
  const out = {};
  for (const role of ["bat", "bowl", "fld", "str"]) {
    if (!stf[role]) continue;
    const pid = (spMap[role] && SPECIALIST_PROFILES[spMap[role]] && SPECIALIST_PROFILES[spMap[role]].role === role)
      ? spMap[role]
      : defaultStaffProfileFor(teamKey, role);
    if (pid && SPECIALIST_PROFILES[pid]) out[role] = SPECIALIST_PROFILES[pid];
  }
  return out;
}

function computeTeamStaffFx(teamKey) {
  const act = getActiveStaffProfiles(teamKey);
  const fx = {
    batScale: 1, ppBat: false, wktProt: 0.98,
    bowlScale: 1, deathSpec: false, swingSpec: false, spinSpec: false,
    fldScale: 1, catchBonus: 1,
    strDrainMul: 0.75, strLateScale: 1
  };
  if (act.bat && act.bat.fx) Object.assign(fx, act.bat.fx);
  if (act.bowl && act.bowl.fx) Object.assign(fx, act.bowl.fx);
  if (act.fld && act.fld.fx) Object.assign(fx, act.fld.fx);
  if (act.str && act.str.fx) Object.assign(fx, act.str.fx);
  return fx;
}

function buyStaff(team, role, profileId) {
  const spec = STAFF_ROLES[role];
  if (!spec) return { ok: false, err: "Invalid specialist role" };
  const ow = ensureOwner(team);
  ow.staff = Object.assign({ bat: 0, bowl: 0, fld: 0, str: 0 }, ow.staff || {});
  ow.staffProfiles = ow.staffProfiles || {};
  const chosenId = (profileId && SPECIALIST_PROFILES[profileId] && SPECIALIST_PROFILES[profileId].role === role)
    ? profileId
    : defaultStaffProfileFor(team, role);
  const prof = chosenId ? SPECIALIST_PROFILES[chosenId] : null;
  const nowId = ow.staffProfiles[role] || defaultStaffProfileFor(team, role);
  if (ow.staff[role] && (!profileId || nowId === chosenId)) return { ok: false, err: `${spec.label} already works for you this season` }; // another one may be signed in his place
  const takenIds = getTakenStaffIds(team);
  if (prof && takenIds.has(prof.id)) return { ok: false, err: `${prof.name} is already hired by another franchise this season!` };
  const cost = (prof && prof.cost) || spec.cost;
  if ((ow.tokens || 0) < cost) return { ok: false, err: `Need ${cost} Tokens (have ${ow.tokens || 0} T)` };
  ow.tokens -= cost;
  ow.staff[role] = 1;
  if (prof) ow.staffProfiles[role] = prof.id;
  ST.news = (ST.news || []).concat([`${spec.icon} ${team} hired ${prof ? prof.name + " (" + spec.label + ")" : spec.label} (${cost} T).`]).slice(-40);
  persist();
  return { ok: true, tokens: ow.tokens, staff: ow.staff, staffProfiles: ow.staffProfiles, profile: prof };
}

function getDevEffects() {
  fillAllStaff();
  const players = {};
  for (const [k, v] of Object.entries(ST.playerDev || {})) {
    if (!v) continue;
    players[k] = {
      drills: v.drills || {},
      curedWeak: !!v.curedWeak,
      motivation: v.motivation != null ? v.motivation : 72
    };
  }
  const teams = {};
  for (const [tk, ow] of Object.entries(ST.owners || {})) {
    const c = ow && ow.coachId ? ST.coaches[ow.coachId] : null;
    teams[tk] = {
      staff: Object.assign({ bat: 0, bowl: 0, fld: 0, str: 0 }, (ow && ow.staff) || {}),
      staffFx: computeTeamStaffFx(tk),
      loyal: (c && Array.isArray(c.loyal)) ? c.loyal : []
    };
  }
  return { players, teams };
}

function getDevBonuses() {
  const out = {};
  for (const [k, pd] of Object.entries(ST.playerDev || {})) {
    if (pd && pd.ratingGain) out[k] = pd.ratingGain;
  }
  return out;
}

function recordMatchTokens(winner, loser, opts = {}) {
  if (winner) {
    const ow = ensureOwner(winner);
    const bonus = (opts.isFinal ? 25 : opts.isPlayoff ? 10 : 3) + (opts.upset ? 2 : 0);
    ow.tokens = Math.min(200, (ow.tokens || 100) + bonus);
  }
  if (loser && opts.isFinal) {
    const ow = ensureOwner(loser);
    ow.tokens = Math.min(200, (ow.tokens || 100) + 15);
  }
  persist();
}

function buyScoutingBoost(team) {
  const ow = ensureOwner(team);
  if (ow.scoutingBoost > 0) return { ok: false, err: "Scouting & Analytics boost already active this season" };
  if ((ow.tokens || 0) < 25) return { ok: false, err: "Need 25 Tokens (have " + (ow.tokens || 0) + " T)" };
  ow.tokens -= 25;
  ow.scoutingBoost = 1;
  ST.news = (ST.news || []).concat([`🔍 ${team} bought a 1-season Scouting & Analytics boost (-25 T).`]).slice(-40);
  persist();
  return { ok: true, tokens: ow.tokens, scoutingBoost: 1 };
}

function intensiveTrain(team, slotIdx, P, isYoungFn) {
  const ow = ensureOwner(team);
  const si = Math.max(0, Math.min((ow.maxSlots || 2) - 1, Number(slotIdx) || 0));
  const slot = (ow.training || [])[si];
  if (!slot) return { ok: false, err: "Assign a player to this slot first" };
  if ((ow.tokens || 0) < 10) return { ok: false, err: "Need 10 Tokens for Intensive Camp (have " + (ow.tokens || 0) + " T)" };
  ow.tokens -= 10;
  const pi = slot.playerIdx, pd = ensurePlayerDev(pi);
  const young = isYoungFn ? !!isYoungFn(pi) : false;
  slot.progress = (slot.progress || 0) + 65;
  pd.motivation = clamp((pd.motivation || 72) + 8, 25, 99);
  let leveled = false;
  if (slot.progress >= 100) {
    slot.progress -= 100;
    if (slot.drill === "weakness_rehab") {
      pd.curedWeak = true;
      pd.lastNote = "⚡ Intensive Rehab cured weakness";
    } else {
      pd.drills[slot.drill] = Math.min(5, (pd.drills[slot.drill] || 0) + 1);
      const cap = young ? 5 : 2;
      if (pd.ratingGain < cap) { pd.ratingGain += 1; leveled = true; }
      pd.priceMul = r2(Math.min(1.40, (pd.priceMul || 1.0) + 0.06));
      pd.lastNote = `⚡ Intensive ${DRILLS[slot.drill]?.label || slot.drill} (+1 Rating)`;
    }
  }
  persist();
  return { ok: true, tokens: ow.tokens, progress: slot.progress, leveled, ratingGain: pd.ratingGain };
}

function hubSnapshot(r, M, P, ScoutAI, includeWarRoom) {
  fillAllStaff();
  const base = snapshot();
  const s = r && r.s;
  const teams = (s && s.teams) || {};
  const tour = s && s.tour;
  const ownersFull = base.owners.map(o => {
    const rawOw = ST.owners[o.team] || {};
    const ch = TEAM_CHARACTER[o.team] || { identity: "Balanced Franchise", desc: "Adapts to home pitch and squad depth." };
    const coachObj = rawOw.coachId ? ST.coaches[rawOw.coachId] : null;
    const training = (rawOw.training || []).filter(Boolean).map((sl, idx) => ({
      slot: idx, playerIdx: sl.playerIdx,
      playerName: (P && P[sl.playerIdx]) ? P[sl.playerIdx][0] : ("#" + sl.playerIdx),
      role: (P && P[sl.playerIdx]) ? P[sl.playerIdx][1] : "",
      drill: sl.drill, drillLabel: (DRILLS[sl.drill] || {}).label || sl.drill,
      progress: sl.progress || 0,
      specMatch: !!(coachObj && DRILLS[sl.drill] && DRILLS[sl.drill].matchStyles.includes(coachObj.style))
    }));
    const loyalNames = (coachObj && Array.isArray(coachObj.loyal) ? coachObj.loyal : []).map(i => P && P[i] ? P[i][0] : null).filter(Boolean);
    return {
      ...o,
      identity: ch.identity, desc: ch.desc,
      staff: Object.assign({ bat: 0, bowl: 0, fld: 0, str: 0 }, rawOw.staff || {}),
      staffProfiles: rawOw.staffProfiles || {},
      activeStaffProfiles: getActiveStaffProfiles(o.team),
      maxSlots: rawOw.maxSlots || 2,
      training,
      coach: o.coach ? {
        ...o.coach,
        styleKey: coachObj ? coachObj.style : "",
        w: coachObj && coachObj.stats ? coachObj.stats.w : 0,
        p: coachObj && coachObj.stats ? coachObj.stats.p : 0,
        loyal: loyalNames,
        night: coachObj && coachObj.night ? coachObj.night : { p: 0, w: 0, titles: 0 }
      } : null
    };
  });

  // Collect players from current room squads (or top 60 players if in lobby)
  const seen = new Set(), players = [];
  const pushPlayer = (idx, teamCode) => {
    if (seen.has(idx) || !P || !P[idx]) return;
    seen.add(idx);
    const p = P[idx], pd = (ST.playerDev && ST.playerDev[idx]) || { ratingGain: 0, motivation: 72, breakout: false, priceMul: 1.0, curedWeak: false, drills: {}, lastNote: "" };
    const baseR = p[3] || 75;
    const _rd = tour && tour.rDelta && tour.rDelta[idx], _rl = P[idx] ? P[idx][1] : "BAT"; const liveDelta = _rd ? (_rl === "BOWL" ? (_rd[1] || 0) : (_rl === "BAT" || _rl === "WK") ? (_rd[0] || 0) : ((_rd[0] || 0) + (_rd[1] || 0)) / 2) : 0;
    const liveR = Math.round(clamp(baseR + (pd.ratingGain || 0) + liveDelta, 45, 99));
    const young = ScoutAI && ScoutAI.isYoung ? !!ScoutAI.isYoung(idx) : false;
    const formVal = liveDelta >= 1.5 ? "Hot" : liveDelta <= -1.5 ? "Cold" : "Steady";
    const baseCr = p[2] || 0.5;
    const mktCr = r2(baseCr * (pd.priceMul || 1.0) * (1 + Math.max(0, pd.ratingGain || 0) * 0.08));
    players.push({
      id: idx, name: p[0], role: p[1], team: teamCode || "Pool",
      baseR, liveR, delta: liveR - baseR, young, form: formVal,
      motivation: pd.motivation != null ? pd.motivation : 72,
      breakout: !!pd.breakout, baseCr, mktCr,
      curedWeak: !!pd.curedWeak, drills: pd.drills || {}, lastNote: pd.lastNote || ""
    });
  };
  for (const k of Object.keys(teams)) {
    const T = teams[k];
    if (T && Array.isArray(T.sq)) T.sq.forEach(i => pushPlayer(i, k));
  }
  if (players.length < 30 && P) {
    for (let i = 0; i < Math.min(P.length, 60); i++) pushPlayer(i, "Pool");
  }
  players.sort((a, b) => (b.breakout - a.breakout) || (b.delta - a.delta) || (b.liveR - a.liveR));


  // Team Valuation & Performance Leaderboard
  const tableRows = (tour && tour.tbl) ? tour.tbl : null;
  const valuations = ownersFull.map(o => {
    const T = teams[o.team] || {};
    const sq = Array.isArray(T.sq) ? T.sq : [];
    let squadBaseCr = 0, squadMktCr = 0, growthPts = 0, topP = null, topDelta = -99;
    for (const idx of sq) {
      if (!P || !P[idx]) continue;
      const pd = (ST.playerDev && ST.playerDev[idx]) || { ratingGain: 0, priceMul: 1.0 };
      const bCr = P[idx][2] || 0.5;
      const mCr = bCr * (pd.priceMul || 1.0) * (1 + Math.max(0, pd.ratingGain || 0) * 0.08);
      squadBaseCr += bCr;
      squadMktCr += mCr;
      growthPts += (pd.ratingGain || 0);
      const _rd = tour && tour.rDelta && tour.rDelta[idx], _rl = P[idx] ? P[idx][1] : "BAT"; const liveDelta = _rd ? (_rl === "BOWL" ? (_rd[1] || 0) : (_rl === "BAT" || _rl === "WK") ? (_rd[0] || 0) : ((_rd[0] || 0) + (_rd[1] || 0)) / 2) : 0;
      const totD = (pd.ratingGain || 0) + liveDelta;
      if (totD > topDelta) { topDelta = totD; topP = P[idx][0]; }
    }
    const row = Array.isArray(tableRows) ? tableRows.find(x => x.t === o.team) : null;
    const wins = row ? (row.w || 0) : (o.coach && o.coach.night ? o.coach.night.w || 0 : 0);
    const played = row ? (row.p || 0) : (o.coach && o.coach.night ? o.coach.night.p || 0 : 0);
    const coachVal = o.coach ? (o.coach.value || 60) : 0;
    const perfBonus = wins * 3.5 + (o.coach && o.coach.night ? (o.coach.night.titles || 0) * 15 : 0);
    const totalVal = r2(squadMktCr + coachVal * 0.25 + (o.tokens || 0) * 0.1 + perfBonus);
    const baseVal = r2(squadBaseCr + coachVal * 0.25 + 10);
    const trendPct = baseVal > 0 ? Math.round(((totalVal - baseVal) / baseVal) * 100) : 0;
    return {
      team: o.team, totalVal, squadMktCr: r2(squadMktCr), growthPts,
      wins, played, coachName: o.coach ? o.coach.name : "Vacant", coachVal,
      tokens: o.tokens || 0, trendPct, topP: topP || "—", topDelta: r2(topDelta === -99 ? 0 : topDelta)
    };
  }).sort((a, b) => b.totalVal - a.totalVal);

  // v454: Coach's War Room — live observations, nightly tournament debriefs, and 1-click actionable suggestions
  const warRoom = {};
  const tourRes = (tour && Array.isArray(tour.res)) ? tour.res : [];
  const tourTbl = (tour && M && M.table) ? (M.table(tour) || []) : [];
  for (const o of ownersFull) {
    const tk = o.team;
    const rawOw = ST.owners[tk] || {};
    const coach = o.coach;
    const T = teams[tk];
    const sq = (T && Array.isArray(T.sq) && T.sq.length) ? T.sq : [];
    const xi = (T && Array.isArray(T.xi) && T.xi.length) ? T.xi : sq.slice(0, 11);
    const staff = Object.assign({ bat: 0, bowl: 0, fld: 0, str: 0 }, rawOw.staff || {});
    const obs = [];
    const sugs = [];

    const night = (coach && coach.night) || { p: 0, w: 0, titles: 0 };
    const nightWr = night.p ? Math.round(100 * night.w / night.p) : null;
    const tblRow = tourTbl.find(x => x.k === tk);
    const teamMatches = tourRes.filter(x => x && (x.a === tk || x.b === tk));
    let wLive = 0, pLive = 0;
    for (const x of teamMatches) { if (x.w) { pLive++; if (x.w === tk) wLive++; } }
    if (night.p >= 3) {
      obs.push({
        tag: "NIGHTLY",
        tone: nightWr >= 55 ? "good" : nightWr <= 42 ? "warn" : "info",
        text: `Nightly tournament form: ${night.w}W-${night.p - night.w}L (${nightWr}% win rate${night.titles ? `, ${night.titles} title(s)` : ""}). ${nightWr >= 55 ? "Our core template is beating the league." : nightWr <= 42 ? "We're leaking close games — tighten bowling depth & fielding." : "Competitive, with room to sharpen middle/death overs."}`
      });
    }
    if (pLive > 0) {
      const nrrTxt = tblRow && tblRow.nrr != null ? ` (NRR ${tblRow.nrr >= 0 ? "+" : ""}${tblRow.nrr})` : "";
      obs.push({
        tag: "LIVE TOUR",
        tone: (wLive / pLive) >= 0.55 ? "good" : (wLive / pLive) < 0.4 ? "warn" : "info",
        text: `Current tournament: ${wLive}W-${pLive - wLive}L${nrrTxt}.`
      });
    }

    if (sq.length && P) {
      const spinCnt = xi.filter(i => M && M.isSpin && M.isSpin(i)).length;
      const deathCnt = xi.filter(i => M && M.bowlPhase && M.bowlPhase(i) === "DEATH" && M.bowlSkill && M.bowlSkill(i) >= 75).length;
      const avgFld = xi.length && M && M.baseFldSkill ? Math.round(xi.reduce((s0, i) => s0 + M.baseFldSkill(i), 0) / xi.length) : 80;
      const hp = rawOw.homePitch || HOME_PITCH[tk] || "bal";

      if ((hp === "dry" || hp === "slow") && spinCnt < 2) {
        obs.push({ tag: "PITCH FIT", tone: "warn", text: `Home pitch is ${hp.toUpperCase()}, but your XI only has ${spinCnt} spinner(s). Add a quality spinner to exploit turn.` });
      } else if (deathCnt < 2) {
        obs.push({ tag: "DEATH BOWL", tone: "warn", text: `Only ${deathCnt} dedicated DEATH-phase bowler(s) in your XI — risk of leaking runs in overs 17–20.` });
      } else {
        obs.push({ tag: "BALANCE", tone: "good", text: `Solid XI balance for ${hp.toUpperCase()} conditions (${spinCnt} spin, ${deathCnt} death specialists, avg Fielding ${avgFld}).` });
      }

      if (avgFld < 79) {
        obs.push({ tag: "FIELDING", tone: "warn", text: `XI average fielding is ${avgFld} — dropped catches and boundary leaks will cost tight chases.` });
        if (!staff.fld) {
          sugs.push({ title: "Hire Fielding Coach (15 T)", why: STAFF_ROLES.fld.desc, action: { t: "coach_staff", team: tk, role: "fld" }, btn: "🧤 Hire (15 T)", canAfford: (o.tokens || 0) >= 15 });
        }
      }

      const sqPlayers = players.filter(pl => pl.team === tk);
      const hot = sqPlayers.filter(pl => pl.form === "Hot").slice(0, 2);
      const cold = sqPlayers.filter(pl => pl.form === "Cold").slice(0, 2);
      if (hot.length) {
        obs.push({ tag: "HOT FORM", tone: "good", text: `In-form match-winners: ${hot.map(x => `${x.name} (★${x.liveR})`).join(", ")}. Back them in key phases.` });
      }
      if (cold.length) {
        const target = cold[0];
        const drillRec = target.role === "BOWL" ? "yorker_accuracy" : "weakness_rehab";
        obs.push({ tag: "COLD FORM", tone: "warn", text: `Cold streak alert: ${cold.map(x => `${x.name} (${x.delta})`).join(", ")}. Schedule targeted camp work.` });
        sugs.push({ title: `Assign ${DRILLS[drillRec].label} to ${target.name}`, why: "Rebuilds confidence and cures technical leaks in Slot 1.", action: { t: "coach_train", team: tk, slotIdx: 0, playerIdx: target.id, drill: drillRec }, btn: "🏋️ Assign Slot 1", canAfford: true });
      }
    } else {
      obs.push({ tag: "PRE-AUCTION", tone: "info", text: `Coach ${coach ? coach.name : "Staff"} is prepping for the ${o.identity} blueprint on ${o.homePitch.toUpperCase()} home tracks.` });
    }

    const _stCnt = Object.values(staff).filter(Boolean).length;
    if (_stCnt < 4 && !staff.bat && (o.tokens || 0) >= 20) sugs.push({ title: "Hire Batting Coach (20 T)", why: STAFF_ROLES.bat.desc, action: { t: "coach_staff", team: tk, role: "bat" }, btn: "🏏 Hire (20 T)", canAfford: true });
    if (_stCnt < 4 && !staff.bowl && (o.tokens || 0) >= 20) sugs.push({ title: "Hire Bowling Coach (20 T)", why: STAFF_ROLES.bowl.desc, action: { t: "coach_staff", team: tk, role: "bowl" }, btn: "🎯 Hire (20 T)", canAfford: true });
    if (_stCnt < 4 && !staff.fld && !sugs.some(x => x.action && x.action.role === "fld") && (o.tokens || 0) >= 15) sugs.push({ title: "Hire Fielding Coach (15 T)", why: STAFF_ROLES.fld.desc, action: { t: "coach_staff", team: tk, role: "fld" }, btn: "🧤 Hire (15 T)", canAfford: true });
    if (_stCnt < 4 && !staff.str && (o.tokens || 0) >= 15) sugs.push({ title: "Hire Strength & Conditioning Coach (15 T)", why: STAFF_ROLES.str.desc, action: { t: "coach_staff", team: tk, role: "str" }, btn: "💪 Hire (15 T)", canAfford: true });
    if ((o.maxSlots || 2) < 3 && (o.tokens || 0) >= 40) sugs.push({ title: "Unlock 3rd Training Slot (20 T)", why: "Develop 3 players simultaneously across every tournament.", action: { t: "coach_slot", team: tk }, btn: "➕ Unlock (20 T)", canAfford: true });

    const activeStaff = Object.entries(STAFF_ROLES).filter(([k]) => staff[k]).map(([, v]) => `${v.icon} ${v.label}`);
    const sqInfo = getTeamSquad(tk, r);
    warRoom[tk] = {
      team: tk,
      squad: sqInfo.sq.slice(0, 25),
      squadSrc: sqInfo.src,
      coachName: coach ? coach.name : "Interim Staff",
      coachStyle: coach ? coach.style : "Balanced",
      hotSeat: !!(coach && coach.hotSeat),
      night,
      activeStaff,
      obs,
      sugs: sugs.slice(0, 4)
    };
  }

  const out = {
    at: Date.now(),
    valuations,
    staffRoles: STAFF_ROLES,
    specialistProfiles: SPECIALIST_PROFILES,
    season: base.season,
    drills: Object.entries(DRILLS).map(([k, v]) => ({ k, label: v.label, short: v.short })),
    owners: ownersFull,
    freeAgents: base.freeAgents,
    players: players.slice(0, 120),
    news: base.news
  };
  if (includeWarRoom) {
    out.warRoom = warRoom;
    out.allCoaches = Object.values(ST.coaches).map(c => ({
      id: c.id, name: c.name, team: c.team || null, style: (STYLES[c.style] || {}).label || c.style,
      styleKey: c.style, aucSkill: c.aucSkill, matchSkill: c.matchSkill, value: c.value,
      hotSeat: !!(c.stats && c.stats.hotSeat)
    })).sort((a, b) => a.name.localeCompare(b.name));
  }
  return out;
}


/* Human Owner poaching a CPU team's coach with Tokens */
function poachCoachForHuman(teamKey, coachId, humanTeams) {
  if (!teamKey || !coachId) return { ok: false, err: "Pick your team first" };
  const ow = ensureOwner(teamKey), c = ST.coaches[coachId];
  if (!c) return { ok: false, err: "Coach not found" };
  if (c.team === teamKey) return { ok: false, err: `${c.name} is already coaching ${teamKey}` };
  if (!c.team) return hireCoachForHuman(teamKey, coachId);
  const sellerKey = c.team, seller = ensureOwner(sellerKey);
  if (Array.isArray(humanTeams) && humanTeams.includes(sellerKey) && sellerKey !== teamKey) {
    return { ok: false, err: `Cannot poach ${c.name} from human-managed ${sellerKey}` };
  }
  const cost = Math.round(c.value * (c.stats && c.stats.hotSeat ? 0.85 : 1.05));
  if ((ow.tokens || 0) < cost) return { ok: false, err: `Need ${cost} Tokens to poach ${c.name} (have ${ow.tokens || 0} T)` };
  // Give the poached CPU franchise the best-fitting Free Agent + the buyout Tokens
  const prev = getCoachForTeam(teamKey);
  if (prev && prev.id !== c.id) prev.team = null;
  const fa = Object.values(ST.coaches).filter(x => !x.team && x.id !== c.id).sort((a, b) => fitScore(sellerKey, b) - fitScore(sellerKey, a))[0];
  ow.tokens -= cost;
  seller.tokens = Math.min(200, (seller.tokens || 100) + cost);
  c.team = teamKey; c.stats.hotSeat = false; ow.coachId = c.id;
  if (fa) { fa.team = sellerKey; fa.stats.hotSeat = false; seller.coachId = fa.id; } else seller.coachId = null;
  ST.news = (ST.news || []).concat([`🤝 POACHED: ${teamKey} poached ${c.name} from ${sellerKey} for ${cost} Tokens${fa ? `; ${sellerKey} hired ${fa.name}` : ""}.`]).slice(-40);
  persist();
  return { ok: true, coach: c, tokens: ow.tokens, cost };
}

/* Nightly AI Scorecard (records every nightly tournament without firing) + 1-per-night CPU Off-Season Review */
function recordNightly(table, champ, teams) {
  if (!Array.isArray(table) || table.length < 4) return;
  ST.nightBuf = ST.nightBuf || {};
  for (const row of table) {
    const k = row.k, c = getCoachForTeam(k);
    if (c) {
      c.night = c.night || { p: 0, w: 0, titles: 0 };
      c.night.p += row.p || 0;
      c.night.w += row.w || 0;
      if (champ === k) c.night.titles += 1;
    }
    const b = ST.nightBuf[k] = ST.nightBuf[k] || { k, p: 0, w: 0, nrrSum: 0, n: 0, champ: 0, sq: null };
    b.p += row.p || 0; b.w += row.w || 0; b.nrrSum += Number(row.nrr || 0); b.n += 1;
    if (champ === k) b.champ += 1;
    const T = teams && teams[k];
    if (T && Array.isArray(T.sq) && T.sq.length >= 11) { if (!b.sq || champ === k) b.sq = T.sq.slice(0, 15); const owN = ensureOwner(k); owN.lastSq = T.sq.slice(0, 18); }
  }
}

function runNightlySeasonReview(DB, force) {
  const today = new Date().toISOString().slice(0, 10);
  if (!force && ST.lastNightReview === today) { persist(); return []; }
  const buf = ST.nightBuf || {};
  let rows = Object.values(buf).filter(x => x.p >= (force ? 1 : 3)).map(x => ({
    k: x.k, p: x.p, w: x.w, nrr: x.n ? +(x.nrrSum / x.n).toFixed(2) : 0, champ: x.champ
  })).sort((a, b) => (b.w / Math.max(1, b.p)) - (a.w / Math.max(1, a.p)) || b.nrr - a.nrr);
  if (force && rows.length < 4) {
    // Admin manual trigger fallback: evaluate franchises from cumulative nightly/coach records
    rows = Object.keys(ST.owners).map(k => {
      const c = getCoachForTeam(k);
      const nt = (c && c.night && c.night.p) ? c.night : ((c && c.stats) || { p: 1, w: 0, titles: 0 });
      return { k, p: Math.max(1, nt.p || 1), w: nt.w || 0, nrr: 0, champ: nt.titles || 0 };
    }).sort((a, b) => (b.w / Math.max(1, b.p)) - (a.w / Math.max(1, a.p)));
  }
  if (rows.length < 4) { persist(); return []; }
  const topChamp = rows.slice().sort((a, b) => b.champ - a.champ)[0].k;
  const cpuTeams = {};
  rows.forEach(r => { const b = buf[r.k]; cpuTeams[r.k] = { ai: true, purse: 8, sq: (b && Array.isArray(b.sq) && b.sq.length >= 11) ? b.sq : [] }; });
  // Evolve each coach's matchSkill (+/-1, clamped 72..98) from nightly win rate
  for (const r of rows) {
    const cc = getCoachForTeam(r.k);
    if (!cc || !r.p) continue;
    const wr = r.w / r.p;
    if (wr >= 0.56) cc.matchSkill = Math.min(98, (cc.matchSkill || 82) + 1);
    else if (wr <= 0.40) cc.matchSkill = Math.max(72, (cc.matchSkill || 82) - 1);
  }
  ST.lastNightReview = today;
  ST.nightRuns = (ST.nightRuns || 0) + 1;
  ST.nightBuf = {};
  const ev = reviewAndNegotiate(rows, topChamp, [], cpuTeams, {});
  if (DB) DB.putDoc({ _id: "coaches", type: "coaches", at: Date.now(), data: ST }).catch(() => {});
  return ev;
}


/* v458: Admin Global Coach, Token, Pitch & Specialist Staff Editor (for any franchise) */
function adminEditFranchise(teamKey, opts, P) {
  if (!teamKey || !HOME_PITCH[teamKey]) return { ok: false, err: "Unknown franchise: " + teamKey };
  const ow = ensureOwner(teamKey);
  const o = opts || {};
  const changes = [];
  if (o.tokens !== undefined && o.tokens !== "" && Number.isFinite(Number(o.tokens))) {
    ow.tokens = clamp(Math.round(Number(o.tokens)), 0, 500);
    changes.push(`Tokens → ${ow.tokens} T`);
  }
  if (o.homePitch && ["flat", "dry", "green", "red", "slow"].includes(String(o.homePitch))) {
    ow.homePitch = String(o.homePitch);
    changes.push(`Pitch → ${ow.homePitch.toUpperCase()}`);
  }
  if (o.coachId !== undefined && o.coachId !== "") {
    if (o.coachId === "__none__") {
      const prev = getCoachForTeam(teamKey);
      if (prev) prev.team = null;
      ow.coachId = null;
      changes.push("Head Coach → Vacant");
    } else {
      const c = ST.coaches[o.coachId];
      if (!c) return { ok: false, err: "Coach not found" };
      const prevMine = getCoachForTeam(teamKey);
      if (prevMine && prevMine.id !== c.id) prevMine.team = null;
      if (c.team && c.team !== teamKey) {
        const oldOw = ensureOwner(c.team);
        oldOw.coachId = null;
      }
      c.team = teamKey;
      c.stats = c.stats || { p: 0, w: 0, titles: 0, hotSeat: false };
      c.stats.hotSeat = false;
      ow.coachId = c.id;
      changes.push(`Coach → ${c.name}`);
    }
  }
  if (o.staffToggle && STAFF_ROLES[o.staffToggle]) {
    ow.staff = Object.assign({ bat: 0, bowl: 0, fld: 0, str: 0 }, ow.staff || {});
    ow.staffProfiles = ow.staffProfiles || {};
    ow.staff[o.staffToggle] = ow.staff[o.staffToggle] ? 0 : 1;
    if (ow.staff[o.staffToggle] && (!ow.staffProfiles[o.staffToggle] || !SPECIALIST_PROFILES[ow.staffProfiles[o.staffToggle]])) {
      ow.staffProfiles[o.staffToggle] = defaultStaffProfileFor(teamKey, o.staffToggle);
    }
    const spProf = ow.staffProfiles[o.staffToggle] ? SPECIALIST_PROFILES[ow.staffProfiles[o.staffToggle]] : null;
    changes.push(`${STAFF_ROLES[o.staffToggle].label}${spProf ? " (" + spProf.name + ")" : ""} → ${ow.staff[o.staffToggle] ? "ON" : "OFF"}`);
  }
  if (o.staffProfile && o.staffProfile.role && STAFF_ROLES[o.staffProfile.role]) {
    const r = o.staffProfile.role, pid = o.staffProfile.id;
    ow.staff = Object.assign({ bat: 0, bowl: 0, fld: 0, str: 0 }, ow.staff || {});
    ow.staffProfiles = ow.staffProfiles || {};
    if (pid === "__off__" || !pid) {
      ow.staff[r] = 0;
      changes.push(`${STAFF_ROLES[r].label} → OFF`);
    } else if (SPECIALIST_PROFILES[pid] && SPECIALIST_PROFILES[pid].role === r) {
      for (const [otherTk, otherOw] of Object.entries(ST.owners || {})) {
        if (otherTk !== teamKey && otherOw && otherOw.staffProfiles && otherOw.staffProfiles[r] === pid) {
          otherOw.staff = otherOw.staff || {}; otherOw.staff[r] = 0; delete otherOw.staffProfiles[r];
        }
      }
      ow.staff[r] = 1;
      ow.staffProfiles[r] = pid;
      changes.push(`${STAFF_ROLES[r].label} → ${SPECIALIST_PROFILES[pid].name}`);
    }
  }
  if (o.resetHotSeat) {
    const c = getCoachForTeam(teamKey);
    if (c && c.stats) { c.stats.hotSeat = false; changes.push("Hot Seat cleared"); }
  }
  if (o.addPlayer != null && Number.isInteger(Number(o.addPlayer))) {
    const idx = Number(o.addPlayer);
    if (!Array.isArray(ow.roster) || !ow.roster.length) ow.roster = getTeamSquad(teamKey, null).sq.slice();
    if (!ow.roster.includes(idx) && ow.roster.length < 25) {
      ow.roster.push(idx);
      const pNm = (P && P[idx] && P[idx][0]) || ("#" + idx);
      changes.push(`+ ${pNm}`);
    }
  }
  if (o.removePlayer != null && Number.isInteger(Number(o.removePlayer))) {
    const idx = Number(o.removePlayer);
    if (!Array.isArray(ow.roster) || !ow.roster.length) ow.roster = getTeamSquad(teamKey, null).sq.slice();
    const pos = ow.roster.indexOf(idx);
    if (pos >= 0) {
      ow.roster.splice(pos, 1);
      const pNm = (P && P[idx] && P[idx][0]) || ("#" + idx);
      changes.push(`- ${pNm}`);
    }
  }
  if (o.loadRealRoster) {
    ow.roster = (FR_REF && Array.isArray(FR_REF[teamKey])) ? FR_REF[teamKey].slice() : [];
    changes.push("Squad → Real IPL Roster");
  }
  if (!changes.length) return { ok: false, err: "No changes specified" };
  ST.news = (ST.news || []).concat([`🔐 ADMIN (${teamKey}): ${changes.join(" · ")}`]).slice(-40);
  persist();
  return { ok: true, msg: `${teamKey}: ${changes.join(" · ")}` };
}

/* v464: Natural Conversational Coach Chat (context-aware memory + distinct coach voices + optional Gemini LLM) */
const COACH_VOICE = {
  c_fleming:  { opener: "Steady and calm here.", tone: "calm, methodical, and big on backing experience" },
  c_mahela:   { opener: "Always thinking two overs ahead.", tone: "sharp, tactical, and obsessive about matchups" },
  c_flower:   { opener: "Let's keep it direct and honest.", tone: "candid, analytical, and focused on high-impact batting" },
  c_gambhir:  { opener: "No excuses — we play to win.", tone: "intense, fearless, and uncompromising on intent" },
  c_vettori:  { opener: "Good to catch up.", tone: "measured, smart, and focused on bowling angles" },
  c_nehra:    { opener: "Length ball, clear mind — simple!", tone: "energetic, practical, and big on bowling fundamentals" },
  c_sanga:    { opener: "Always happy to talk cricket.", tone: "thoughtful, articulate, and big on value & smart chases" },
  c_badani:   { opener: "Let's build this unit properly.", tone: "grounded, encouraging, and focused on youth balance" },
  c_ponting:  { opener: "Love the energy — let's get after it.", tone: "fiery, positive, and aggressive" },
  c_langer:   { opener: "Discipline first, results follow.", tone: "structured, tough, and focused on execution" }
};

function askCoach(teamKey, question, r, M, P, Perf, history) {
  if (!teamKey || !HOME_PITCH[teamKey]) return { ok: false, err: "Pick a valid franchise" };
  const ow = ensureOwner(teamKey);
  const c = getCoachForTeam(teamKey);
  const st = c ? (STYLES[c.style] || STYLES.balanced_builder) : STYLES.balanced_builder;
  const tc = TEAM_CHARACTER[teamKey] || { identity: "Balanced Contender", desc: "Adapts to conditions." };
  const coachName = c ? c.name : `${teamKey} Interim Coach`;
  const voice = (c && COACH_VOICE[c.id]) || { opener: "Good to talk.", tone: "practical and focused" };
  const q = String(question || "").trim();
  const ql = q.toLowerCase();
  const hist = Array.isArray(history) ? history.slice(-8) : [];
  const lastCoachTurn = [...hist].reverse().find(h => h && h.who === "coach" && h.res);
  const lastTopic = lastCoachTurn && lastCoachTurn.res && lastCoachTurn.res.topic ? lastCoachTurn.res.topic : "";
  const lastPlayerIdx = lastCoachTurn && lastCoachTurn.res && lastCoachTurn.res.playerIdx != null ? lastCoachTurn.res.playerIdx : null;

  const s = r && r.s;
  const T = s && s.teams && s.teams[teamKey];
  const tour = s && s.tour;
  const sqInfo = getTeamSquad(teamKey, r);
  const sq = sqInfo.sq;
  const sqSrc = sqInfo.src;
  const staff = Object.assign({ bat: 0, bowl: 0, fld: 0, str: 0 }, ow.staff || {});
  const pitch = ow.homePitch || HOME_PITCH[teamKey] || "flat";

  let rec = null, recentMatches = [], teamRpoFor = 0, teamRpoAg = 0, collapses = 0;
  if (tour && M && M.table) {
    try { rec = M.table(tour).find(x => x.k === teamKey) || null; } catch (e) {}
    const resList = (tour.res || []).filter(m => m.a === teamKey || m.b === teamKey);
    let rf = 0, bf = 0, ra = 0, ba = 0;
    for (const m of resList.slice(-6)) {
      const isA = m.a === teamKey;
      const my = isA ? m.sa : m.sb, op = isA ? m.sb : m.sa;
      recentMatches.push({ opp: isA ? m.b : m.a, my: `${my.r}/${my.w}`, op: `${op.r}/${op.w}`, won: m.win === teamKey });
      rf += my.r || 0; bf += Math.max(6, (my.o || 0) * 6 || (tour.ov || 10) * 6);
      ra += op.r || 0; ba += Math.max(6, (op.o || 0) * 6 || (tour.ov || 10) * 6);
      if ((my.w || 0) >= 7) collapses++;
    }
    if (bf > 0) teamRpoFor = +(rf * 6 / bf).toFixed(2);
    if (ba > 0) teamRpoAg = +(ra * 6 / ba).toFixed(2);
  }
  const night = (c && c.night) || { p: 0, w: 0, titles: 0 };
  const liveWr = rec && rec.p ? Math.round(100 * rec.w / rec.p) : null;
  const nightWr = night.p ? Math.round(100 * night.w / night.p) : null;

  const perfMap = {};
  try {
    if (Perf && Perf.snapshot) {
      for (const row of Perf.snapshot()) perfMap[row[0]] = { m: row[1], r: row[3], b: row[4], w: row[8], rc: row[9], bb: row[10], fi: row[14] };
    }
  } catch (e) {}

  const diagPlayer = idx => {
    const p = P && P[idx]; if (!p) return null;
    const name = p[0], role = p[1], rat = p[3];
    const pd = ST.playerDev[idx] || {};
    const pf = perfMap[idx] || {};
    const form = pf.fi != null ? +pf.fi : 0;
    const mot = pd.motivation != null ? pd.motivation : 72;
    const wload = (tour && tour.wl && tour.wl[idx]) || 0;
    const sr = pf.b >= 12 ? +(pf.r * 100 / pf.b).toFixed(1) : null;
    const econ = pf.bb >= 12 ? +(pf.rc * 6 / pf.bb).toFixed(2) : null;
    const issues = [];
    let recDrill = role === "BOWL" ? "yorker_accuracy" : "power_hitting";
    if (form <= -1.0) issues.push(`his form is cold (${form.toFixed(1)})`);
    if (mot < 62) issues.push(`motivation is low (${mot}/100)`);
    if (wload >= 2) issues.push(`he's carrying heavy fatigue (${wload} straight matches)`);
    if (role !== "BOWL" && sr !== null && sr < 118) { issues.push(`his strike rate has bogged down at ${sr}`); recDrill = "spin_reading"; }
    if ((role === "BOWL" || role === "AR") && econ !== null && econ > 9.6) { issues.push(`he's going for ${econ} an over`); recDrill = "slower_ball"; }
    if (role === "BOWL" && (M && M.isSpin && M.isSpin(idx)) && pitch === "green") issues.push(`a spinner on our Green seam deck is a tough matchup`);
    if (role === "BOWL" && !(M && M.isSpin && M.isSpin(idx)) && pitch === "dry") issues.push(`pace on a Dry turner needs more cutters and variations`);
    return { idx, name, role, rat, form: +form.toFixed(1), mot, wload, sr, econ, issues, recDrill, severity: (form <= -1 ? 2 : 0) + (mot < 62 ? 1 : 0) + (wload >= 2 ? 1 : 0) + (sr !== null && sr < 118 ? 1 : 0) + (econ !== null && econ > 9.6 ? 2 : 0) };
  };

  // Find mentioned players (supports 1 or 2 players for comparisons!)
  const matchedPlayers = [];
  if (ql.length >= 3 && P) {
    const seenIdx = new Set();
    const scan = pool => {
      for (const idx of pool) {
        if (seenIdx.has(idx)) continue;
        const nm = (P[idx] && P[idx][0] || "").toLowerCase();
        if (!nm) continue;
        const parts = nm.split(/\s+/).filter(x => x.length >= 4);
        if (ql.includes(nm) || parts.some(pt => ql.includes(pt))) {
          seenIdx.add(idx);
          const dp = diagPlayer(idx);
          if (dp) matchedPlayers.push(dp);
          if (matchedPlayers.length >= 2) break;
        }
      }
    };
    if (sq.length) scan(sq);
    if (matchedPlayers.length < 2) scan(P.map((_, i) => i));
  }

  // Resolve pronoun follow-ups ("him", "his", "he", "that player") to last discussed player
  if (!matchedPlayers.length && lastPlayerIdx != null && /\b(him|his|he|that player|same guy|train him|drop him|back him)\b/.test(ql)) {
    const dp = diagPlayer(lastPlayerIdx);
    if (dp) matchedPlayers.push(dp);
  }

  // Check if user mentioned another franchise ("how do we beat MI", "what about CSK")
  const mentionedTeam = Object.keys(HOME_PITCH).find(tk => tk !== teamKey && new RegExp("\\b" + tk.toLowerCase() + "\\b").test(ql));

  const squadDiags = sq.map(diagPlayer).filter(Boolean).sort((a, b) => b.severity - a.severity || a.form - b.form);
  const redFlags = squadDiags.filter(x => x.severity >= 2).slice(0, 4);
  const topStars = squadDiags.slice().sort((a, b) => b.rat - a.rat || b.form - a.form).slice(0, 3);
  const spinCnt = sq.filter(i => M && M.isSpin && M.isSpin(i)).length;
  const paceCnt = sq.filter(i => P[i] && (P[i][1] === "BOWL" || P[i][1] === "AR") && !(M && M.isSpin && M.isSpin(i))).length;
  const wkCnt = sq.filter(i => P[i] && P[i][1] === "WK").length;
  const coldCnt = squadDiags.filter(x => x.form <= -1.0).length;
  const tiredCnt = squadDiags.filter(x => x.wload >= 2).length;
  const activeStaff = Object.entries(STAFF_ROLES).filter(([k]) => staff[k]).map(([, v]) => v.label);
  const loyalNames = (c && Array.isArray(c.loyal) && P) ? c.loyal.map(i => P[i] && P[i][0]).filter(Boolean).slice(0, 4) : [];

  const actions = [];
  let topic = "general";
  let playerIdx = null;
  let followups = ["What's our auction plan?", "How does our XI look?", "Any player worries?"];
  let reply = "";

  // Handle conversational follow-ups ("why?", "tell me more", "what should we do?", "elaborate")
  const isFollowup = /^(why|how|more|tell me more|elaborate|explain|what next|what should we do|and\?|go on|ok|okay|sure|hmm)\b/.test(ql) || (ql.length <= 22 && /\b(why|more|fix|next)\b/.test(ql));

  if (/^(thank|thanks|thx|cheers|great|nice|awesome|cool|got it|sounds good)\b/.test(ql)) {
    topic = lastTopic || "general";
    reply = `Anytime, boss. Whenever you want to tweak the ${teamKey} XI, talk auction targets, or check on someone's form, I'm right here.`;
    followups = ["How's our form?", "Auction plan", "Best XI & pitch"];
  } else if (/^(hi|hello|hey|yo|sup|namaste|good morning|good evening|how are you|what'?s up)\b/.test(ql)) {
    topic = "greeting";
    const recLine = rec && rec.p
      ? `We're ${rec.w}W-${rec.l}L (${liveWr}% win rate) in the live tournament with ${sq.length} players in the squad.`
      : night.p
        ? `Across the nightly leagues we're sitting at ${night.w}W-${night.p - night.w}L (${nightWr}% win rate, ${night.titles || 0} titles) on our ${pitch.toUpperCase()} home deck.`
        : `We're in pre-season mode right now on ${pitch.toUpperCase()} home tracks with ${ow.tokens} tokens in the bank.`;
    const moodLine = (c && c.stats && c.stats.hotSeat)
      ? "Honestly, I'm feeling the pressure on the hot seat, so I want to get our combinations spot-on."
      : "The mood in the dressing room is focused and upbeat.";
    reply = `Hey boss — ${coachName} here. ${voice.opener} ${recLine}\n\n${moodLine} What's on your mind — auction targets, match tactics, or a specific player?`;
    followups = ["What's our auction plan?", "Why are we losing?", "Check on our players"];
  } else if (/who are you|your style|philosophy|about you|hot seat|career/.test(ql)) {
    topic = "persona";
    const stDesc = `I'm ${coachName}, coaching ${teamKey} with a ${st.label} philosophy (${voice.tone}).`;
    const statLine = c && c.stats && c.stats.seasons
      ? `In this save I've coached ${c.stats.seasons} season(s) (${c.stats.w || 0}W in ${c.stats.p || 0} games, ${c.stats.titles || 0} title(s)) — Auction ${c.aucSkill || 85}, Match ${c.matchSkill || 85}.`
      : `My ratings sit at ${c ? c.aucSkill : 85} for Auction reading and ${c ? c.matchSkill : 85} for Match tactics.`;
    const hsLine = (c && c.stats && c.stats.hotSeat) ? " Right now I'm on the hot seat, so results this cycle really matter." : "";
    reply = `${stDesc} My job is to match ${teamKey}'s "${tc.identity}" identity to our ${pitch.toUpperCase()} home pitch.\n\n${statLine}${hsLine}`;
    followups = ["What's our auction plan?", "Best XI for our pitch", "Any staff we need?"];
  } else if (matchedPlayers.length === 2) {
    topic = "player";
    const [a, b] = matchedPlayers;
    playerIdx = a.idx;
    const better = (a.rat + a.form * 2) >= (b.rat + b.form * 2) ? a : b;
    reply = `Comparing ${a.name} (${a.role}, ★${a.rat}) and ${b.name} (${b.role}, ★${b.rat}) — right now I'd lean toward ${better.name} for our ${pitch.toUpperCase()} conditions.\n\n`
      + `${a.name} is at ${a.form >= 0 ? "+" : ""}${a.form} form (motivation ${a.mot}/100${a.sr != null ? `, SR ${a.sr}` : ""}${a.econ != null ? `, Econ ${a.econ}` : ""}), while ${b.name} is at ${b.form >= 0 ? "+" : ""}${b.form} form (motivation ${b.mot}/100${b.sr != null ? `, SR ${b.sr}` : ""}${b.econ != null ? `, Econ ${b.econ}` : ""}).`;
    if (sq.includes(a.idx) && a.severity >= 1) actions.push({ label: `🏋️ Train ${a.name.split(" ").pop()}`, type: "train", team: teamKey, playerIdx: a.idx, drill: a.recDrill });
    if (sq.includes(b.idx) && b.severity >= 1) actions.push({ label: `🏋️ Train ${b.name.split(" ").pop()}`, type: "train", team: teamKey, playerIdx: b.idx, drill: b.recDrill });
    followups = [`Tell me more about ${a.name.split(" ").pop()}`, "Best XI & pitch", "Auction plan"];
  } else if (matchedPlayers.length === 1) {
    topic = "player";
    const mp = matchedPlayers[0];
    playerIdx = mp.idx;
    const inSq = sq.includes(mp.idx);
    const statusTxt = mp.issues.length
      ? `To be honest, there are a couple of things to watch: ${mp.issues.join(", and ")}.`
      : mp.form >= 1.2
        ? `He's in terrific touch (+${mp.form} form, motivation ${mp.mot}/100) — I'd keep backing him in his primary role.`
        : `He looks steady right now (★${mp.rat}, form ${mp.form >= 0 ? "+" : ""}${mp.form}, motivation ${mp.mot}/100) with no red flags.`;
    const numTxt = (mp.sr != null || mp.econ != null)
      ? `\n\nLooking at his recent numbers:${mp.sr != null ? ` batting at a ${mp.sr} strike rate` : ""}${mp.sr != null && mp.econ != null ? " and" : ""}${mp.econ != null ? ` bowling at ${mp.econ} RPO` : ""} (workload: ${mp.wload} straight games).`
      : "";
    const drillTxt = inSq
      ? ` If you want to sharpen him up, a ${DRILLS[mp.recDrill].label} session would help most.`
      : ` He isn't in our active ${teamKey} squad right now, ${st.auc && st.auc.ceilDelta < 0 ? "so I'd only bid for him if the price stays disciplined." : "though he'd fit nicely if we target him in the auction."}`;
    reply = `${mp.name} (${mp.role}, ★${mp.rat}) — ${statusTxt}${numTxt}${drillTxt}`;
    if (inSq) actions.push({ label: `🏋️ Assign ${DRILLS[mp.recDrill].label}`, type: "train", team: teamKey, playerIdx: mp.idx, drill: mp.recDrill });
    followups = [inSq ? "Who else is struggling?" : "What's our auction plan?", "Best XI & pitch", "Why are we losing?"];
  } else if (mentionedTeam) {
    topic = "opponent";
    const oppC = getCoachForTeam(mentionedTeam);
    const oppPitch = (ST.owners[mentionedTeam] && ST.owners[mentionedTeam].homePitch) || HOME_PITCH[mentionedTeam] || "flat";
    const oppTc = TEAM_CHARACTER[mentionedTeam] || { identity: "Balanced", desc: "" };
    reply = `Against ${mentionedTeam}, you're up against ${oppC ? oppC.name : "their interim staff"} (${oppC ? (STYLES[oppC.style] || {}).label : "Balanced"}). Their identity is "${oppTc.identity}" and they play on ${oppPitch.toUpperCase()} home tracks.\n\nTo beat them, disrupt their core early — if we're at home on our ${pitch.toUpperCase()} deck, lean hard into ${pitch === "dry" || pitch === "slow" ? "spin through the middle overs" : pitch === "green" ? "new-ball seam movement" : "powerplay aggression and death yorkers"}.`;
    followups = ["Best XI & pitch", "Bowling plan", "Batting plan"];
  } else if ((isFollowup && lastTopic === "bat") || /bat|collaps|powerplay|score|run|middle/.test(ql)) {
    topic = "bat";
    const rateTxt = teamRpoFor > 0
      ? `Right now we're scoring at ${teamRpoFor} RPO${teamRpoFor < 8.0 ? ", which is a touch slow through the middle overs" : ", which is a healthy tempo"}.`
      : (c && c.o && (c.o.bat_agg || 0) > 0.04)
        ? `With our aggressive batting approach, I want us taking the powerplay on and backing our boundary hitters.`
        : `I prefer a measured batting tempo — build a platform in overs 1–6, rotate strike against spin in the middle, and launch late.`;
    const colTxt = collapses > 0
      ? ` Losing 7+ wickets in ${collapses} of our last ${recentMatches.length} games tells me the middle order is getting exposed too early.`
      : "";
    const staffTxt = staff.bat
      ? " Having our Batting Coach active gives us a nice +25% boost on batting drills and timing."
      : " We don't have a Batting Coach hired yet, though — turning one on would noticeably steady our timing and camp growth.";
    reply = `${rateTxt}${colTxt}\n\nOn our ${pitch.toUpperCase()} home pitch, ${pitch === "dry" || pitch === "slow" ? "rotating strike against spin without panicking is the whole game." : "we should aim for 9.5+ an over and punish anything loose."}${staffTxt}`;
    if (!staff.bat) actions.push({ label: "🏏 Enable Batting Coach", type: "staff", team: teamKey, role: "bat" });
    followups = ["How's our bowling?", "Any player worries?", "What's our auction plan?"];
  } else if ((isFollowup && lastTopic === "bowl") || /bowl|death|leak|runs|econ|spin|pace|yorker/.test(ql)) {
    topic = "bowl";
    const econTxt = teamRpoAg > 0
      ? `We've been conceding ${teamRpoAg} RPO lately${teamRpoAg > 9.0 ? " — we're leaking too many boundaries at the death and giving batters easy release balls." : " — our containment has actually been solid."}`
      : `On a ${pitch.toUpperCase()} deck, ${pitch === "dry" || pitch === "slow" ? "our spinners and cutter bowlers should control overs 7 to 16." : pitch === "green" ? "we want our quicks hitting a hard seam-up length early." : "execution of wide yorkers and slower balls at the death decides matches."}`;
    const balTxt = sq.length
      ? ` In our current squad we have ${paceCnt} pace and ${spinCnt} spin options${tiredCnt > 0 ? `, with ${tiredCnt} bowler(s) carrying heavy workload` : ""}.`
      : "";
    const staffTxt = staff.bowl
      ? " Our Bowling Coach is already active, which helps death execution."
      : " Bringing in a Bowling Coach would give us an immediate edge on death-over accuracy.";
    reply = `${econTxt}${balTxt}\n\n${staffTxt}`;
    if (!staff.bowl) actions.push({ label: "🎯 Enable Bowling Coach", type: "staff", team: teamKey, role: "bowl" });
    if (!staff.str && tiredCnt > 0) actions.push({ label: "💪 Enable Strength Coach", type: "staff", team: teamKey, role: "str" });
    followups = ["How's our batting?", "Should we train anyone?", "Best XI & pitch"];
  } else if ((isFollowup && lastTopic === "auction") || /auction|bid|buy|target|purse|retain|scout|moneyball|sign/.test(ql)) {
    topic = "auction";
    const auc = st.auc || {};
    const focus = (auc.spinMul || 1) > 1.06 ? "quality spin and middle-overs control" : (auc.paceMul || 1) > 1.06 ? "express pace and death-bowling specialists" : (auc.starMul || 1) > 1.06 ? "marquee match-winners" : (auc.arMul || 1) > 1.06 ? "multi-skill all-rounders" : "undervalued depth and smart steals";
    const disc = (auc.ceilDelta || 0) > 0 ? "I'm willing to push hard for A+ stars when they fit" : (auc.ceilDelta || 0) < 0 ? "I keep strict value ceilings and never chase overpriced bidding wars" : "I like balanced bidding without blowing the purse on one name";
    const loyalTxt = loyalNames.length ? ` Players I really trust and try to bring back are ${loyalNames.join(", ")}.` : "";
    reply = `Going into the auction with ${teamKey} (${tc.identity}), my priority is ${focus} suited to ${pitch.toUpperCase()} pitches. ${disc}.${loyalTxt}\n\nWe currently have ${ow.tokens} tokens and a +${ow.scoutingBoost || 0} scouting boost — ${pitch === "dry" || pitch === "slow" ? "let's make sure we leave with at least 2–3 frontline spinners." : "let's lock down a reliable death bowler and a destructive finisher early."}`;
    followups = ["Best XI & pitch", "Who are our loyal players?", "Training & staff"];
  } else if ((isFollowup && lastTopic === "xi") || /xi|lineup|eleven|order|open|finish|pitch|tactic|plan|strategy|matchup|squad/.test(ql)) {
    topic = "xi";
    if (sq.length) {
      reply = `Right now we have ${sq.length} players in ${teamKey}'s room squad (${paceCnt} pace, ${spinCnt} spin, ${wkCnt} WK).${topStars.length ? ` Our main pillars are ${topStars.map(x => `${x.name} (★${x.rat})`).join(", ")}.` : ""}\n\nFor our ${pitch.toUpperCase()} home deck, ${pitch === "dry" && spinCnt < 2 ? "we're a spinner light — try to squeeze extra overs from all-rounders." : pitch === "green" && paceCnt < 3 ? "our seam depth is a bit thin, so protect the new-ball quicks." : "the balance fits our home conditions well — keep your best death bowler for overs 17–20."}`;
    } else {
      reply = `Once we build the ${teamKey} squad, I want an XI tailored for ${pitch.toUpperCase()} conditions: two fearless openers, a steady anchor at 3, two spin-hitters/finishers at 5–6, and ${pitch === "dry" || pitch === "slow" ? "three spinners alongside two quicks." : "three frontline quicks plus a wrist or finger spinner."}\n\nKeep a specialist keeper in the XI so we don't drop half-chances.`;
    }
    followups = ["What's our auction plan?", "How's our bowling?", "Any player worries?"];
  } else if ((isFollowup && lastTopic === "train") || /train|drill|staff|token|improve|develop|grow/.test(ql)) {
    topic = "train";
    const tr = ow.training || [];
    const trTxt = tr.length
      ? `We have ${tr.length}/${ow.maxSlots || 2} training slots running (${tr.map(x => `${(P && P[x.playerIdx] ? P[x.playerIdx][0] : "#" + x.playerIdx)} on ${DRILLS[x.drill] ? DRILLS[x.drill].label : x.drill}`).join(", ")}).`
      : `All ${ow.maxSlots || 2} training slots are currently empty, so we're leaving free player growth on the table.`;
    const stTxt = activeStaff.length
      ? `Active staff: ${activeStaff.join(", ")}.`
      : `We have zero specialist staff active right now — turning on Batting or Bowling Coach speeds up every drill by 25%.`;
    reply = `${trTxt} ${stTxt}\n\nWe have ${ow.tokens} tokens available.${redFlags.length ? ` First guy I'd put in the nets is ${redFlags[0].name} (${DRILLS[redFlags[0].recDrill].label}).` : ""}`;
    if (!staff.bat) actions.push({ label: "🏏 Enable Batting Coach", type: "staff", team: teamKey, role: "bat" });
    if (!staff.bowl) actions.push({ label: "🎯 Enable Bowling Coach", type: "staff", team: teamKey, role: "bowl" });
    if (redFlags.length) actions.push({ label: `🏋️ Train ${redFlags[0].name.split(" ").pop()}`, type: "train", team: teamKey, playerIdx: redFlags[0].idx, drill: redFlags[0].recDrill });
    followups = ["Any player worries?", "Why are we losing?", "Auction plan"];
  } else if (/loyal|reunion|favourites?|favorites?|trusted|core/.test(ql)) {
    topic = "loyal";
    if (loyalNames.length) {
      reply = `The players I've built the strongest bond with at ${teamKey} are ${loyalNames.join(", ")}. I'll always push +6% harder to retain or bring them back in the auction.`;
    } else if (sq.length) {
      const core = topStars.length ? topStars.map(x => `${x.name} (★${x.rat})`).join(", ") : `${sq.length} squad players`;
      reply = `We haven't locked post-season loyalty tags yet, so right now my core pillars from our ${sqInfo.src.toLowerCase()} squad are ${core}. Once we finish a playoff or title run together, they'll become official loyal targets.`;
    } else {
      reply = `No loyal tags are locked yet for ${teamKey}. Assign players in the Squad panel below or run a season, and I'll track my core targets automatically.`;
    }
    followups = ["Best XI & pitch", "Auction plan", "Check our players"];
  } else if (/player|wrong|slump|form|drop|bench|weak|worry|worries/.test(ql)) {
    topic = "players";
    if (redFlags.length) {
      playerIdx = redFlags[0].idx;
      reply = `If I'm being candid, ${redFlags.length} player(s) are hurting our rhythm right now. ${redFlags.map(p => `${p.name} (${p.role}, ★${p.rat}) — ${p.issues.join(" and ")}`).join("; ")}.\n\nLet's get ${redFlags[0].name} onto ${DRILLS[redFlags[0].recDrill].label} right away to turn his form around.`;
      redFlags.slice(0, 2).forEach(p => actions.push({ label: `🏋️ Train ${p.name.split(" ").pop()}`, type: "train", team: teamKey, playerIdx: p.idx, drill: p.recDrill }));
    } else if (sq.length) {
      reply = `Honestly, the squad looks healthy right now — no major slumps or red flags. ${topStars.length ? `${topStars[0].name} (${topStars[0].form >= 0 ? "+" : ""}${topStars[0].form} form) is leading the group well.` : ""} Keep rotating workloads so nobody burns out.`;
    } else {
      reply = `No players are assigned to ${teamKey} yet. Use the 🏏 Squad panel right below to add players or load the IPL Roster, or drop any player's name (like "Bumrah" or "Kohli") and I'll give you my read on him right away.`;
    }
    followups = ["Training & staff", "Bowling audit", "Batting audit"];
  } else {
    topic = "general";
    const losing = (liveWr !== null && liveWr < 50) || (liveWr === null && nightWr !== null && nightWr < 48);
    const recTxt = (rec && rec.p)
      ? `We're ${rec.w}W-${rec.l}L (${liveWr}% win rate, NRR ${rec.nrr >= 0 ? "+" : ""}${rec.nrr}) in this tournament.`
      : night.p
        ? `Across nightly leagues we're ${night.w}W-${night.p - night.w}L (${nightWr}% win rate, ${night.titles || 0} titles).`
        : `We're gearing up for a fresh season on ${pitch.toUpperCase()} home tracks (${tc.identity}).`;
    const reasons = [];
    if (teamRpoFor > 0 && teamRpoAg > 0 && teamRpoAg - teamRpoFor > 0.6) reasons.push(`we're conceding ${teamRpoAg} RPO while scoring ${teamRpoFor} RPO`);
    if (collapses >= 2) reasons.push(`we've had ${collapses} batting collapses (7+ wickets)`);
    if (coldCnt >= 2) reasons.push(`${coldCnt} players are in a cold form slump`);
    if (tiredCnt > 0) reasons.push(`${tiredCnt} bowler(s) are fatigued`);
    if ((pitch === "dry" && spinCnt < 2 && sq.length) || (pitch === "green" && paceCnt < 3 && sq.length)) reasons.push(`our pace/spin mix doesn't fit our ${pitch.toUpperCase()} pitch`);
    if (activeStaff.length === 0) reasons.push("we have no specialist coaches active yet");

    const whyTxt = reasons.length
      ? ` The main things holding us back: ${reasons.join(", and ")}.`
      : losing
        ? " Margins have been tight in the key middle and death overs."
        : " Things are competitive — a couple of smart tweaks in training and matchups will push us over the top.";
    reply = `${recTxt}${whyTxt}\n\nAsk me about batting, bowling, our auction plan, or any player by name if you want to dig deeper.`;
    if (activeStaff.length === 0) {
      actions.push({ label: "🎯 Enable Bowling Coach", type: "staff", team: teamKey, role: "bowl" });
      actions.push({ label: "💪 Enable Strength Coach", type: "staff", team: teamKey, role: "str" });
    }
    if (redFlags.length) {
      actions.push({ label: `🏋️ Fix ${redFlags[0].name.split(" ").pop()}`, type: "train", team: teamKey, playerIdx: redFlags[0].idx, drill: redFlags[0].recDrill });
    }
    followups = ["How's our bowling?", "How's our batting?", "What's our auction plan?"];
  }

  return {
    ok: true, team: teamKey, coachName, style: st.label, question: q || "Hi",
    topic, playerIdx, reply, bullets: [], playerFlags: redFlags, recentMatches,
    actions: actions.slice(0, 3), followups
  };
}

async function askCoachAsync(teamKey, question, r, M, P, Perf, history) {
  const base = askCoach(teamKey, question, r, M, P, Perf, history);
  const apiKey = process.env.GEMINI_API_KEY, claudeKey = process.env.ANTHROPIC_API_KEY;
  if ((!apiKey && !claudeKey) || !base || !base.ok || typeof fetch !== "function") return base;
  try {
    const ow = ensureOwner(teamKey);
    const c = getCoachForTeam(teamKey);
    const st = c ? (STYLES[c.style] || STYLES.balanced_builder) : STYLES.balanced_builder;
    const tc = TEAM_CHARACTER[teamKey] || {};
    const sqInfoA = getTeamSquad(teamKey, r);
    const sqNames = (sqInfoA.sq.length && P) ? sqInfoA.sq.map(i => P[i] ? `${P[i][0]}(${P[i][1]},★${P[i][3]})` : "").filter(Boolean).slice(0, 18) : [];
    const histArr = (Array.isArray(history) ? history.slice(-6) : []);
    const histTxt = histArr.map(h => h.who === "user" ? `Owner: ${h.text}` : `${base.coachName}: ${(h.res && h.res.reply) || ""}`).join("\n");
    const sys = `You are ${base.coachName}, Head Coach of IPL franchise ${teamKey} (${st.label} style, home pitch ${(ow.homePitch || "flat").toUpperCase()}, identity: ${tc.identity || ""}). `
      + `Tokens: ${ow.tokens}. Squad (${sqInfoA.src}): ${sqNames.length ? sqNames.join(", ") : "Not drafted yet"}. `
      + `Local analysis context: ${base.reply} `
      + `Reply naturally in 2-4 conversational sentences directly to the franchise owner/admin as ${base.coachName}. Never use bullet lists or robotic headers.`;
    const prompt = (histTxt ? `Recent chat:\n${histTxt}\n\n` : "") + `Owner: ${question}`;

    if (claudeKey) {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 5000);
      try {
        const cr = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST", signal: ctl.signal,
          headers: { "content-type": "application/json", "x-api-key": claudeKey, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: process.env.CLAUDE_MODEL || "claude-haiku-4-5", max_tokens: 240, system: sys, messages: [{ role: "user", content: prompt }] })
        });
        if (cr.ok) {
          const cj = await cr.json();
          const ct = cj && cj.content && cj.content[0] && cj.content[0].text;
          if (ct && ct.trim()) { base.reply = ct.trim(); base.ai = "claude"; return base; }
        } else { console.error("claude coach", cr.status); }
      } catch (e) {} finally { clearTimeout(to); }
    }

    if (apiKey) {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sys }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.75, maxOutputTokens: 240 }
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const txt = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
        if (txt && txt.trim()) { base.reply = txt.trim(); base.ai = "gemini"; }
      }
    }
  } catch (e) {}
  return base;
}

module.exports = {
  STYLES, HOME_PITCH, STAFF_ROLES, SPECIALIST_PROFILES, getActiveStaffProfiles, attachDB, syncFromDB, persist, getCoachForTeam, getCoachOffsets,
  TEAM_CHARACTER, DRILLS, OWNER_TRAITS, getOwnerProfile, fitScore, auctionMul, coachDirective, assignTraining, buyExtraSlot, buyScoutingBoost, intensiveTrain, getDevBonuses, getDevEffects, buyStaff, recordMatchTokens, processPlayerGrowth, reviewAndNegotiate, hireCoachForHuman, poachCoachForHuman, recordNightly, runNightlySeasonReview, setFranchiseRosters, adminEditFranchise, askCoach, askCoachAsync, snapshot, hubSnapshot,
  _state: () => ST, _reset: () => { ST = defaultState(); persist(); }
};
