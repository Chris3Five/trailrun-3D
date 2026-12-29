/* TrailRun Coach: builds a cycling plan towards your goal, adapts it as you ride, and predicts your race.
   Everything stays on this device (localStorage 'trailrun-coach'). Loaded after the main script, so it uses its globals. */
(() => {
'use strict';
const KEY = 'trailrun-coach';
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DOWL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const pad = n => String(n).padStart(2, '0');
const dkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dparse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = dparse(k); d.setDate(d.getDate() + n); return dkey(d); };
const dow = k => (dparse(k).getDay() + 6) % 7;
const monday = k => addDays(k, -dow(k));
const today = () => dkey(new Date());
const daysBetween = (a, b) => Math.round((dparse(b) - dparse(a))/864e5);
const fmtDay = (k, o = {weekday:'short', day:'numeric', month:'short'}) => dparse(k).toLocaleDateString('en-GB', o);
const fmtDur = m => { m = Math.round(m); if (m < 60) return m + ' min'; const h = Math.floor(m/60), r = m % 60; return r ? `${h}h${pad(r)}` : `${h}h`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'})[c]);
const cl = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------------- state ---------------- */
let C = load();
function load(){ let c; try { c = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {} c = c && typeof c === 'object' ? c : fresh();
  // fill in anything an older version didn't keep
  const f = fresh(); for (const k of Object.keys(f)) if (c[k] == null) c[k] = f[k];
  if (c.plan){ c.plan.off = c.plan.off || {}; c.plan.days = c.plan.days || {}; c.plan.weeks = c.plan.weeks || []; if (!c.plan.weeks.length) c.plan = null; }
  return c; }
function fresh(){ return {v:2, profile:null, plan:null, chat:[], notes:[], history:{}, loads:{}, adj:100, recent:[]}; }
// days you told me you can't ride (a wedding, travel): nothing gets moved onto them
const isOff = k => !!(C.plan && C.plan.off && C.plan.off[k]);
function setOff(k){ if (!C.plan) return; C.plan.off = C.plan.off || {}; C.plan.off[k] = true; }
function save(){ try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) { toast("Couldn't save your plan on this device.", 5000); } }

const RACES = {
  '70.3':    {name:'Ironman 70.3', km:90,  rp:80, if:0.78, taper:2},
  ironman:   {name:'Ironman',      km:180, rp:71, if:0.70, taper:2},
  olympic:   {name:'Olympic triathlon', km:40, rp:90, if:0.88, taper:1},
  sprint:    {name:'Sprint triathlon',  km:20, rp:95, if:0.92, taper:1},
  fondo:     {name:'Gran fondo',   km:100, rp:76, if:0.75, taper:1},
  tt:        {name:'40 km time trial', km:40, rp:96, if:0.95, taper:1},
  mtbstage:  {name:'MTB stage race (several days)', km:271, rp:85, if:0.68, taper:2, mtb:true},
};
// sani2c 2027 (sani2c.co.za): day 1 89 km / 1,027 m, day 2 96 km / 1,896 m, day 3 86 km / 1,042 m
const SANI2C = [[89, 1027], [96, 1896], [86, 1042]];
const isMtb = g => !!(g && g.type === 'race' && RACES[g.raceType] && RACES[g.raceType].mtb);
const stagesOf = g => isMtb(g) ? (g.stages && g.stages.length ? g.stages : SANI2C) : null;
const raceDays = g => { if (!g || g.type !== 'race') return []; const n = isMtb(g) ? stagesOf(g).length : 1; return Array.from({length:n}, (_, i) => addDays(g.date, i)); };
function applyNames(){ const m = C.profile && isMtb(C.profile.goal);
  NAMES.longrp = m ? 'Long Ride with Climbs' : 'Long Ride with Race-Pace Blocks'; NAMES.racepace = m ? 'Climbing Repeats' : 'Race-Pace Ride'; }
const PHASE = {base:{name:'Base', col:'#38c6a8'}, build:{name:'Build', col:'#c8e64a'}, peak:{name:'Peak', col:'#ffb03d'}, taper:{name:'Taper', col:'#b9a2ff'}, rec:{name:'Recovery', col:'#8a97a6'}};
const HARD = new Set(['sweetspot', 'tempo', 'overunder', 'threshold', 'vo2', 'racepace', 'longrp', 'ramp', 'race']);

/* ---------------- workouts: written as steps, compiled to the app's segments ---------------- */
// step: {t:label, d:minutes, p:[from, to] % of FTP, w:[from,to] absolute watts (ramp), g:group}; or {rep:n, items:[steps], g}
const S1 = (t, d, p, to = p, g = null) => ({t, d, p:[p, to], g});
function genSteps(type, D, ctx){
  if (ctx.pos == null) ctx = {...ctx, pos:ctx.weekIdx || 0};
  const rt = RACES[ctx.raceType] || RACES['70.3'], wu = D >= 90 ? 15 : 10, cd = D >= 90 ? 10 : 5;
  const steps = [S1('Warm up', wu, 50, 72)], end = [S1('Cool down', cd, 55, 45)];
  let main = [], sub = '', kind = 'Endurance';
  const work = D - wu - cd;
  // as many blocks as fit; if even the minimum doesn't fit, shorten the blocks rather than overrun the session
  const blocks = (L, rec, pct, label, max, min = 1) => { while (L > 6 && min*L + (min - 1)*rec > work) L -= 2;
    const n = cl(Math.floor((work + rec)/(L + rec)), min, max); return {n, L, items:[S1(label, L, pct, pct, label)], rec}; };
  switch (type){
    case 'recovery': return {kind:'Recovery', sub:'easy spin', steps:[S1('Spin up', 5, 45, 55), S1('Easy', D - 10, 55), S1('Cool down', 5, 50, 40)]};
    case 'endurance': kind = 'Endurance'; sub = 'zone 2'; main = [S1('Endurance', work, 66)]; break;
    case 'long': { kind = 'Endurance'; sub = 'long zone 2';
      if (ctx.phase === 'base' && D >= 100 && ctx.weekIdx > 1){ const t = Math.min(20, Math.round(work*0.15));
        main = [S1('Endurance', Math.round((work - 2*t)/2), 66), S1('Tempo', t, 80, 80, 'Tempo'), S1('Endurance', work - 2*t - Math.round((work - 2*t)/2), 66), S1('Tempo', t, 80, 80, 'Tempo')]; sub = '2 tempo blocks'; }
      else main = [S1('Endurance', work, 66)]; break; }
    case 'longrp': { const mtb = !!rt.mtb; kind = mtb ? 'Climbing' : 'Race pace'; const L = mtb ? 15 : ctx.raceType === 'olympic' || ctx.raceType === 'sprint' ? 10 : 20, rec = 8, lab = mtb ? 'Climb' : 'Race pace';
      const pre = Math.round(work*0.25), n = cl(Math.floor((work*0.6 + rec)/(L + rec)), 1, mtb ? 5 : 4);
      main = [S1('Endurance', pre, 66), {rep:n, items:[S1(lab, L, rt.rp, rt.rp, lab)], rest:S1(mtb ? 'Descend / easy' : 'Steady', rec, mtb ? 58 : 65)}];
      const used = pre + n*L + (n - 1)*rec; if (work - used >= 3) main.push(S1('Endurance', work - used, 66));
      sub = mtb ? `${n}×${L} min climbs` : `${n}×${L} min at race pace`; break; }
    case 'tempo': { kind = 'Tempo'; const b = blocks(ctx.pos < 2 ? 12 : 15, 5, 82, 'Tempo', 4, 2);
      main = [{rep:b.n, items:b.items, rest:S1('Easy', 5, 60)}]; sub = `${b.n}×${b.L} min`; break; }
    case 'sweetspot': { kind = 'Sweet spot'; const b = blocks(ctx.phase === 'base' ? [10, 12, 12, 15, 15, 20][Math.min(5, ctx.pos)] : 20, 5, 90, 'Sweet spot', ctx.pos < 2 ? 3 : 4, 2);
      main = [{rep:b.n, items:b.items, rest:S1('Recover', 5, 55)}]; sub = `${b.n}×${b.L} min`; break; }
    case 'overunder': { kind = 'Threshold'; const n = cl(Math.floor((work + 4)/12), 3, 6);
      main = [{rep:n, items:[S1('Under', 2, 95, 95, 'Over-unders'), S1('Over', 1, 105, 105, 'Over-unders'), S1('Under', 2, 95, 95, 'Over-unders'), S1('Over', 1, 105, 105, 'Over-unders'), S1('Under', 2, 95, 95, 'Over-unders')], rest:S1('Recover', 4, 55)}];
      sub = `${n}×8 min`; break; }
    case 'threshold': { kind = 'Threshold'; const b = blocks(ctx.phase === 'peak' ? 20 : [10, 12, 15, 15, 20][Math.min(4, ctx.pos >> 1)], 6, 96, 'Threshold', 3, 2);
      main = [{rep:b.n, items:b.items, rest:S1('Recover', 6, 55)}]; sub = `${b.n}×${b.L} min`; break; }
    case 'vo2': { kind = 'VO2 max'; const L = 4, n = cl(Math.floor((work - 5 + 4)/8), 4, 6);
      main = [S1('Easy', 5, 60), {rep:n, items:[S1('Effort', L, 115, 115, 'VO2 efforts')], rest:S1('Recover', 4, 50)}]; sub = `${n}×${L} min`; break; }
    case 'racepace': { if (rt.mtb){ kind = 'Climbing'; const b = blocks(12, 6, 90, 'Climb', 4, 3);   // long climbs just under threshold, with a seated/standing surge to finish each
        main = [{rep:b.n, items:[S1('Climb', b.L - 1, 90, 90, 'Climb'), S1('Kick over the top', 1, 110, 110, 'Climb')], rest:S1('Descend / easy', b.rec, 55)}]; sub = `${b.n}×${b.L} min climbs`; break; }
      kind = 'Race pace'; const short = rt.km <= 40, b = blocks(short ? 10 : 20, short ? 5 : 8, rt.rp + 2, 'Race pace', 3, 2);
      main = [{rep:b.n, items:b.items, rest:S1('Easy', b.rec, 60)}]; sub = `${b.n}×${b.L} min at race pace`; break; }
    case 'opener': kind = 'Openers'; sub = '3×1 min'; main = [S1('Endurance', Math.max(5, work - 12), 62), {rep:3, items:[S1('Opener', 1, 108, 108, 'Openers')], rest:S1('Easy', 3, 55)}]; break;
    case 'ramp': { const r = WORKOUTS.find(w => w.id === 'ramp'); return {kind:'Test', sub:'measures your FTP', ramp:true, segs:r.segs}; }
  }
  // fill to the planned length with endurance before the cool-down
  const all = [...steps, ...main, ...end], used = stepMins(all);
  if (D - used >= 3) main.push(S1('Endurance', D - used, 65));
  return {kind, sub, steps:[...steps, ...main, ...end]};
}
function stepMins(st){ let m = 0; for (const s of st){ if (s.rep){ m += s.rep*stepMins(s.items) + (s.rest ? (s.rep - 1)*s.rest.d : 0); } else m += s.d; } return m; }
function compile(st, scale){
  const out = [], k = p => p >= 76 ? Math.round(p*scale/100) : p;
  const one = (s, g) => out.push(seg(s.d, k(s.p[0]), s.t, {to:k(s.p[1]), g:s.g ? (g || s.g) : null}));
  for (const s of st){
    if (s.rep) for (let i = 1; i <= s.rep; i++){ s.items.forEach(x => one(x, x.g ? `${x.g} ${i}` : null)); if (s.rest && i < s.rep) one(s.rest); }
    else one(s);
  }
  return out;
}
const NAMES = {endurance:'Endurance Ride', recovery:'Recovery Spin', long:'Long Endurance Ride', longrp:'Long Ride with Race-Pace Blocks', tempo:'Tempo Ride',
  sweetspot:'Sweet Spot Ride', overunder:'Over-Under Ride', threshold:'Threshold Ride', vo2:'VO2 Max Intervals', racepace:'Race-Pace Ride', opener:'Race Openers', ramp:'Ramp Test', race:'Race day'};
function durName(D){ if (D < 60 || D % 30) return D + '-Min'; const h = D/60; return (Number.isInteger(h) ? h : h.toFixed(1)) + '-Hour'; }
function sessName(s){ return s.type === 'ramp' || s.type === 'race' || s.type === 'opener' ? NAMES[s.type] : `${durName(s.dur)} ${NAMES[s.type]}`; }

function why(s){
  const g = C.profile && C.profile.goal, race = g && g.type === 'race', rt = race ? (RACES[g.raceType] || RACES['70.3']) : null, ph = s.phase;
  if (isMtb(g)){
    const st = stagesOf(g);
    const M = {
      long: s.b2b ? "The second long ride of your weekend. Back-to-back days teach your body to ride well on tired legs, which is exactly what a stage race asks of you on days 2 and 3. Keep it steady and eat and drink as you will in the race."
        : ph === 'base' ? "Your long ride builds the endurance a multi-day stage race depends on. Stay in zone 2 and practise eating every 30 minutes: on a stage race you have to fuel for tomorrow as well as today." : null,
      longrp:"Stage races are decided on the climbs, day after day. These 15-minute blocks at about 85% of FTP copy the long drags of a stage like sani2c's 1,900 m day. Ride them seated and smooth, as you would on a dirt climb, and fuel throughout.",
      racepace:"Climbing repeats just under threshold, each finishing with a hard minute to get over the top. Mountain bike climbs are steep and uneven, so this builds the power to stay with your partner when the gradient kicks up.",
      race:s.stage != null && st[s.stage] ? `Stage ${s.stage + 1} of ${st.length}: ${st[s.stage][0]} km with ${st[s.stage][1].toLocaleString('en-GB')} m of climbing. ${s.stage === 0 ? "Start easier than you want: there are more days to come." : s.stage === st.length - 1 ? "Last day: empty the tank." : "Ride the climbs steadily and eat early: tomorrow is another stage."} Eat about every 30 minutes, and refuel and rest as soon as you finish.` : null,
    };
    if (M[s.type]) return M[s.type];
  }
  const W = {
    recovery:"An easy spin to help your legs absorb the hard work. Keep it truly easy: if in doubt, go slower. This is where the fitness from the last few days actually sinks in.",
    endurance:"Steady zone 2 riding builds the aerobic engine everything else sits on, and it adds training time without much fatigue. You should be able to talk the whole way.",
    long: ph === 'base' ? "Your long ride builds the endurance your " + (race ? rt.name + ' bike' : 'harder sessions') + " depends on. Stay in zone 2 and fuel as you would on race day: practise eating and drinking every 20 minutes."
      : "Time in the saddle at an easy effort. It builds durability so you stay strong late in long efforts. Practise your fuelling.",
    longrp: race ? `Race-specific endurance: the blocks are at your ${rt.name} target power (about ${rt.rp}% of FTP). Riding them late in a long ride teaches you to hold race pace when tired. Fuel exactly as you plan to on race day.`
      : "Blocks of steady, strong riding inside a long ride. They teach you to hold power when you're already tired.",
    tempo:"Tempo is comfortably hard: you can still speak in short sentences. It raises the power you can hold for hours without the fatigue of threshold work.",
    sweetspot:"Sweet spot (88–93% of FTP) gives most of the benefit of threshold work with much less fatigue. Long, smooth blocks build the muscular endurance behind a higher FTP. This is the hard session of your week, so keep the rest easy.",
    overunder:"Over-unders teach you to recover while still working hard around threshold. The surges above FTP load your legs, then you clear the fatigue while riding just under it. They're the hard session of your week, so keep the rest of the ride easy.",
    threshold:"Long blocks just under your FTP: the most direct way to raise it. Pace the first block so you can match it in the last.",
    vo2:"Hard 4-minute efforts raise the ceiling your threshold sits under. Hit every effort at the target rather than going out too hard on the first one.",
    racepace: race ? `Sharpening at slightly above your ${rt.name} target power, so race pace feels controlled on the day.` : "Strong efforts at a pace you could sustain in an event.",
    opener:"A short ride with a few hard minutes to wake your legs up. You should finish feeling fresh and ready, not tired.",
    ramp:"A short test to measure your FTP, so every target in your plan fits you. After a warm-up the target rises 20 W every minute until you can't hold it. Go until you really can't.",
    race:"Race day. Trust your training, ride your target power, and fuel early.",
  };
  return W[s.type] || '';
}
function sessCtx(k){ const w = weekOf(k); return {phase:w ? w.phase : 'base', weekIdx:w ? w.idx : 0, pos:w ? (w.pos ?? w.idx) : 0, raceType:C.profile && C.profile.goal.raceType}; }
function makeDef(k){
  const s = C.plan.days[k]; if (!s || s.type === 'race' || s.status === 'rest') return null;
  const g = genSteps(s.type, s.dur, sessCtx(k));
  const segs = g.segs || compile(g.steps, scaleFor(k));
  return {id:'plan:' + k, name:sessName(s), kind:g.kind, sub:g.sub, why:why({...s, phase:sessCtx(k).phase}), ramp:!!g.ramp, segs, steps:g.steps || null, planDate:k};
}
function register(k){ const def = makeDef(k); if (!def) return null; const i = WORKOUTS.findIndex(w => w.id === def.id); if (i >= 0) WORKOUTS[i] = def; else WORKOUTS.push(def); return def; }

/* ---------------- plan building ---------------- */
function weekOf(k){ if (!C.plan) return null; const m = monday(k); const i = C.plan.weeks.findIndex(w => w.start === m); return i < 0 ? null : {...C.plan.weeks[i], idx:i}; }
function buildPlan(p){
  const t0 = today(), g = p.goal;
  // late in the week, with fewer than two of your riding days left, the plan starts next Monday so week 1 is a real week
  let start = monday(t0);
  const left = p.days.filter(d => addDays(start, d) >= t0).length;
  if (left < 2 && (g.type !== 'race' || daysBetween(addDays(start, 7), g.date) >= 13)) start = addDays(start, 7);
  let n, phases = [];
  if (g.type === 'race'){
    const rEnd = raceDays(g).slice(-1)[0];
    n = cl(Math.ceil((daysBetween(start, rEnd) + 1)/7), 2, 40);
    const rt = RACES[g.raceType], taper = n >= 8 ? rt.taper : 1, body = n - taper;
    const peak = body >= 10 ? 2 : body >= 6 ? 1 : 0, base = Math.max(1, Math.round((body - peak)*0.5)), build = body - peak - base;
    phases = [...Array(base).fill('base'), ...Array(build).fill('build'), ...Array(peak).fill('peak'), ...Array(taper).fill('taper')];
  } else { n = 16; phases = [...Array(6).fill('base'), ...Array(9).fill('build'), 'rec']; }
  const weeks = []; let blockPos = 0;
  phases.forEach((ph, i) => {
    let rec = false;
    if (ph === 'base' || ph === 'build'){ blockPos++; if (blockPos % 4 === 0 && i < phases.length - 1 && phases[i + 1] !== 'taper') rec = true; } else blockPos = 0;
    if (ph === 'rec') rec = true;
    const nb = phases.filter(x => x === ph).length, pos = phases.slice(0, i).filter(x => x === ph).length;
    let f = ph === 'base' ? 0.8 + 0.2*pos/Math.max(1, nb - 1) : ph === 'build' ? 1 + 0.1*pos/Math.max(1, nb - 1) : ph === 'peak' ? 1.05 : ph === 'taper' ? (i === phases.length - 1 ? 0.4 : 0.6) : 0.6;
    if (rec && ph !== 'rec') f *= 0.65;
    weeks.push({start:addDays(start, 7*i), phase:ph, pos, rec, hours:Math.round(p.hours*f*4)/4, evaluated:false});
  });
  const plan = {created:t0, weeks, days:{}, off:{}};
  C.plan = plan;
  // the first week with a riding day still ahead opens with a ramp test, so every target fits you from the start
  const fw = weeks.findIndex(w => p.days.some(d => addDays(w.start, d) >= t0));
  if (fw >= 0 && !(g.type === 'race' && fw === weeks.length - 1)) weeks[fw].firstTest = true;
  weeks.forEach((w, i) => fillWeek(w, i));
  return plan;
}
// pick n days for hard sessions, as far apart as possible from each other and from the other hard days
function pickKeys(cand, fixed, n){
  if (n <= 0 || !cand.length) return [];
  const gap = (a, b) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
  let best = null, bs = -1;
  const combos = (arr, k, st = 0, cur = []) => { if (cur.length === k){ const all = [...cur, ...fixed]; let m = 9;
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) m = Math.min(m, gap(all[i], all[j]));
      const sc = m*10 - cur.reduce((a, d) => a + Math.abs(d - 2), 0)*0.1; if (sc > bs){ bs = sc; best = [...cur]; } return; }
    for (let i = st; i < arr.length; i++){ cur.push(arr[i]); combos(arr, k, i + 1, cur); cur.pop(); } };
  combos(cand, Math.min(n, cand.length));
  return best || [];
}
const LONG_MIN = {ironman:150, '70.3':90, fondo:120, mtbstage:120}, LONG_CAP = {ironman:330, '70.3':180, fondo:240, olympic:150, sprint:120, tt:120, mtbstage:270};
function fillWeek(w, i){
  const p = C.profile, g = p.goal, race = g.type === 'race', lastWeek = i === C.plan.weeks.length - 1, t0 = today();
  const all = [...p.days].sort((a, b) => a - b), avail = all.filter(d => addDays(w.start, d) >= t0);   // only days still ahead
  const days = {};
  const rds = raceDays(g).filter(k => k >= w.start && k <= addDays(w.start, 6));
  if (race && (lastWeek || rds.length)){
    const st = stagesOf(g), est = st ? stageEst() : null;
    raceDays(g).forEach((k, j) => { if (k >= w.start && k <= addDays(w.start, 6)) days[dow(k)] = {type:'race', dur:st ? est[j] : Math.round(RACES[g.raceType].km/32*60), stage:st ? j : null}; });
    const rd = rds.length ? dow(rds[0]) : 7;
    // openers the day or two before the race; an easy ride earlier in the week
    const op = avail.filter(d => d < rd && !days[d]).pop() ?? null; if (op != null) days[op] = {type:'opener', dur:op === rd - 1 ? 30 : 45};
    const e = avail.filter(d => d < (op ?? rd) - 1).slice(-1)[0]; if (e != null) days[e] = {type:'endurance', dur:45};
  } else {
    const ph = w.phase, longD = !avail.length ? null : avail.includes(p.longDay) ? p.longDay : avail.length >= 3 && avail.length === all.length ? avail[avail.length - 1] : null;
    let keys = [], longType = 'long';
    if (w.rec) keys = [];
    else if (ph === 'base') keys = [w.pos % 2 ? 'tempo' : 'sweetspot'];
    else if (ph === 'build') keys = [i % 2 ? 'threshold' : 'overunder', race && i % 2 === 0 ? 'racepace' : 'vo2'];
    else if (ph === 'peak') keys = ['threshold', 'racepace'];
    else if (ph === 'taper') keys = ['racepace'];
    if (race && (ph === 'build' || ph === 'peak') && !w.rec) longType = 'longrp';
    if (all.length <= 2) keys = keys.slice(0, 1);
    if (all.length >= 5 && ph === 'base' && !w.rec && w.pos > 1) keys.push('tempo');
    // the ramp test: first thing in the plan, and at the end of each recovery week, when you're fresh
    let testDay = null;
    if (w.firstTest) testDay = avail.filter(d => d !== longD)[0] ?? null;
    else if (w.rec) testDay = avail.filter(d => d !== longD).slice(-1)[0] ?? null;
    if (testDay != null){ days[testDay] = {type:'ramp', dur:35}; if (w.firstTest) keys = keys.slice(1); }   // in week 1 the test is the hard session
    const fixed = [longD, testDay].filter(d => d != null);
    const kd = pickKeys(avail.filter(d => !fixed.includes(d)), longType === 'longrp' || all.length >= 3 ? fixed : fixed.filter(d => d !== longD), keys.length);
    kd.forEach((d, j) => days[d] = {type:keys[j]});
    if (longD != null && !days[longD]) days[longD] = {type:longType};
    for (const d of avail) if (!days[d]){
      const y = (d + 6) % 7, prevHard = days[y] && (HARD.has(days[y].type) || y === longD);
      days[d] = {type:prevHard || w.rec ? 'recovery' : 'endurance'};
    }
    // durations: the long ride gets the biggest share (more with fewer days), the rest share what's left
    const share = all.length > 0 ? avail.length/all.length : 1;   // a part week gets part of the hours
    const H = w.hours*60*share - (testDay != null ? 35 : 0), ds = Object.keys(days).map(Number).filter(d => d !== testDay), nd = ds.length;
    if (longD != null && days[longD]){
      let fr = nd <= 2 ? 0.55 : nd === 3 ? 0.45 : nd === 4 ? 0.38 : 0.33;
      if (longType === 'longrp' && nd >= 3) fr += 0.05;
      const lo = w.rec || ph === 'taper' ? 60 : (race && LONG_MIN[g.raceType]) || 75, hi = (race ? LONG_CAP[g.raceType] : 180) || 180;
      days[longD].dur = cl(Math.round(H*fr/15)*15, Math.min(lo, hi), hi);
    }
    // stage races: the day after (or before) the long ride becomes a second long ride, to practise riding on tired legs
    if (isMtb(g) && longD != null && days[longD] && !w.rec && (ph === 'build' || ph === 'peak')){
      const b = [longD + 1, longD - 1].find(d => d >= 0 && d <= 6 && days[d] && !HARD.has(days[d].type) && d !== testDay);
      if (b != null) days[b] = {type:'long', b2b:true};
    }
    const others = ds.filter(d => d !== longD), wts = others.map(d => days[d].type === 'recovery' ? 0.6 : HARD.has(days[d].type) ? 1.15 : 1), ws = wts.reduce((a, b) => a + b, 0) || 1;
    const restH = Math.max(0, H - (longD != null && days[longD] ? days[longD].dur : 0));
    others.forEach((d, j) => { const min = HARD.has(days[d].type) ? 60 : days[d].type === 'recovery' ? 30 : 45;
      days[d].dur = cl(Math.round(restH*wts[j]/ws/15)*15, min, days[d].type === 'recovery' ? 60 : 150);
      if (days[d].b2b) days[d].dur = Math.max(days[d].dur, Math.round(days[longD].dur*0.7/15)*15); });
  }
  for (const [d, s] of Object.entries(days)){
    const k = addDays(w.start, +d);
    if (k < t0) continue;   // don't plan the past
    C.plan.days[k] = {type:s.type, dur:s.dur, key:HARD.has(s.type), status:'planned'};
    if (s.stage != null) C.plan.days[k].stage = s.stage; if (s.b2b) C.plan.days[k].b2b = true;
  }
}

/* ---------------- results, fitness and adapting ---------------- */
function tssFromTrack(track, ftp){
  const P = track.map(r => r[3] || 0); if (P.length < 30 || !ftp) return {tss:0, np:0, avg:0};
  let sum = 0, q = 0, cnt = 0; const r30 = [];
  for (let i = 0; i < P.length; i++){ sum += P[i]; if (i >= 30) sum -= P[i - 30]; if (i >= 29){ const a = sum/30; q += a**4; cnt++; } }
  const np = Math.round((q/cnt)**0.25), avg = Math.round(P.reduce((a, b) => a + b, 0)/P.length), IF = np/ftp;
  return {tss:Math.round(P.length*np*IF/(ftp*3600)*100), np, avg, IF};
}
// training load per ride, keyed by the ride's id so a ride you also saved is never counted twice
function logLoad(id, k, tss, min){ C.loads[id] = {k, tss, min:Math.round(min)}; }
function dayLoads(){   // date → {tss, min}, from rides logged here (and the older per-day log)
  const out = {}; const add = (k, tss, min) => { const h = out[k] || (out[k] = {tss:0, min:0}); h.tss += tss || 0; h.min += min || 0; };
  for (const [k, h] of Object.entries(C.history || {})) add(k, h.tss, h.min);
  for (const x of Object.values(C.loads || {})) add(x.k, x.tss, x.min);
  return out;
}
function minsIn(a, b){ const L = dayLoads(); let m = 0; for (const [k, h] of Object.entries(L)) if (k >= a && k <= b) m += h.min; return m; }
// rides saved on this device before the coach existed still count towards your fitness
async function seedLoads(){
  if (typeof dbDo !== 'function') return;
  let list = []; try { list = await dbDo('readonly', st => st.getAll()) || []; } catch (e) { return; }
  let added = 0;
  for (const x of list){ if (!x || x.sport !== 'ride' || !Array.isArray(x.track) || C.loads[x.id]) continue;
    const t = tssFromTrack(x.track, x.ftp || settings.ftp); logLoad(x.id, dkey(new Date(x.start)), t.tss, (x.time || x.track.length)/60); added++; }
  if (added){ save(); const m = $('#coach'); if (m && !m.classList.contains('hidden') && !UI.editing && C.plan) render(); }
}
function fitness(upto = today()){
  const H = dayLoads(), keys = Object.keys(H).sort(); let ctl = 0, atl = 0; const series = [];
  if (!keys.length) return {ctl:0, atl:0, tsb:0, series};
  for (let k = addDays(keys[0], 0); k <= upto; k = addDays(k, 1)){
    const t = (H[k] || {}).tss || 0; ctl += (t - ctl)/42; atl += (t - atl)/7; series.push({k, ctl, atl, tss:t});
  }
  return {ctl:Math.round(ctl), atl:Math.round(atl), tsb:Math.round(ctl - atl), series};
}
function note(text){ C.notes.unshift({t:Date.now(), text}); C.notes = C.notes.slice(0, 40); }
function say(text){ C.chat.push({who:'coach', text, t:Date.now()}); C.chat = C.chat.slice(-60); }

// called when a ride ends
function onFinish(completed){
  if (!isRide() || S.track.length < 30) return;
  const k = today(), min = S.moving/60, t = tssFromTrack(S.track, settings.ftp);
  logLoad('s' + (S.t0 || Date.now()), k, t.tss, min);
  const wk = S.wk, planK = wk && wk.id && wk.id.startsWith('plan:') ? wk.id.slice(5) : null;
  let res = null; C.pending = null;   // never let a rating land on an older ride
  if (planK && C.plan && C.plan.days[planK]){
    const s = C.plan.days[planK], frac = wk.done ? 1 : S.wkT/wk.total;
    // how close you were to the hard parts' targets
    let tw = 0, you = 0;
    wk.segs.forEach((sg, i) => { if (!sg.g || sg.g === 'ramp') return; const L = wk.log[i]; if (L.n < 5) return; tw += wkW(sg, 0.5)*wk.scale/100*L.n; you += L.sum; });
    const hit = tw ? you/tw : null;
    res = {date:k, frac:Math.round(frac*100)/100, hit:hit ? Math.round(hit*100)/100 : null, tss:t.tss, np:t.np, avg:t.avg, min:Math.round(min), name:wk.name};
    s.status = frac >= 0.8 ? 'done' : 'partial'; s.result = res;
    if (wk.ramp){
      // only a test that ran to your limit measures FTP; one stopped early would set it far too low
      const ftp = wk.rampFTP;
      if (ftp == null){ s.status = 'partial';
        const m = `The ramp test stopped before you reached your limit, so I've kept your FTP at ${settings.ftp} W. Do it again when you're fresh.`; note(m); say(m); }
      else { s.status = 'done'; res.frac = 1;
        if (ftp >= 80 && ftp !== settings.ftp){ const old = settings.ftp; settings.ftp = ftp; saveSettings(); const f = $('#sFtp'); if (f) f.value = ftp; C.adj = 100; C.recent = [];
          const big = ftp < old*0.9 ? ` That's a big drop: if something went wrong (the trainer, a cramp), tell me “my FTP is ${old}” to put it back.` : '';
          note(`Ramp test: FTP ${old} → ${ftp} W. Every target in your plan now uses ${ftp} W.`); say(`Nice test. Your FTP is now ${ftp} W (was ${old} W), and I've updated every session in your plan to match.${big}`);
          const bu = $('#bUseFtp'); if (bu){ bu.disabled = true; bu.textContent = `✓ FTP set to ${ftp} W`; } } } }
    C.pending = {date:planK, key:s.key};
  } else if (C.plan){
    const s = C.plan.days[k];
    if (s && s.status === 'planned' && !s.key && s.type !== 'ramp' && min >= s.dur*0.7){ s.status = 'done'; s.result = {date:k, frac:1, tss:t.tss, np:t.np, avg:t.avg, min:Math.round(min), name:'Free ride'};
      note(`Counted your ${fmtDur(min)} free ride as today's ${NAMES[s.type].toLowerCase()}.`); C.pending = {date:k, key:false}; }
  }
  save();
  if (C.plan) askFeel(res);
}
function askFeel(res){
  const old = $('#coachFeel'); if (old) old.remove();   // the summary is reused from ride to ride
  const box = document.createElement('div'); box.className = 'splits'; box.id = 'coachFeel';
  box.innerHTML = `<div class="k">Coach · how did that feel?</div>
    ${res && res.hit != null ? `<p class="sub" style="margin:6px 0">You held <b>${Math.round(res.hit*100)}%</b> of the target power on the hard parts and finished <b>${Math.round(res.frac*100)}%</b> of the session.</p>` : ''}
    <div class="feel"><button class="btn" data-f="easy">😌 Easy</button><button class="btn" data-f="right">👍 Just right</button><button class="btn" data-f="hard">😮‍💨 Hard</button><button class="btn" data-f="too">🥵 Too hard</button></div>
    <p class="sub" id="feelOut" style="margin:6px 0 0"></p>`;
  const anchor = $('#wkSum') || $('#splits') || $('#sumStats'); anchor.insertAdjacentElement('afterend', box);
  box.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const out = adapt(b.dataset.f); box.querySelectorAll('[data-f]').forEach(x => { x.disabled = true; x.classList.toggle('primary', x === b); }); $('#feelOut').textContent = out; });
}
function adapt(feel){
  const p = C.pending; C.pending = null;
  const s = p && C.plan.days[p.date], r = s && s.result;
  if (r) r.feel = feel;
  let msg = '';
  if (s && s.key && s.type !== 'ramp'){
    C.recent.unshift({k:p.date, feel, hit:r.hit, frac:r.frac}); C.recent = C.recent.slice(0, 6);
    // cutting a session short on its own (out of time) isn't a sign the targets are wrong; how it felt and the power you held are
    const struggled = feel === 'too' || (feel === 'hard' && ((r.hit != null && r.hit < 0.9) || r.frac < 0.8)) || (feel !== 'easy' && r.hit != null && r.hit < 0.85);
    const cruised = feel === 'easy' && (r.hit == null || r.hit >= 0.95) && r.frac >= 0.95;
    const last2 = C.recent.filter(x => daysBetween(x.k, p.date) <= 14).slice(0, 2);
    if (struggled){
      if (last2.length === 2 && last2.every(x => x.feel === 'too' || (x.feel === 'hard' && x.hit != null && x.hit < 0.9))){
        const old = settings.ftp; settings.ftp = Math.round(old*0.97/5)*5; saveSettings(); C.adj = 100; C.recent = [];
        msg = `Two tough key sessions in a row: I've set your FTP to ${settings.ftp} W (was ${old} W) so targets fit how you're riding right now. A ramp test will confirm it.`;
      } else { C.adj = Math.max(88, C.adj - 3); msg = `Noted. Your next hard sessions are 3% easier (${C.adj}% of normal). If it keeps feeling like this, I'll lower your FTP.`; }
    } else if (cruised){
      if (last2.length === 2 && last2.every(x => x.feel === 'easy' && (x.hit == null || x.hit >= 0.95))){
        const old = settings.ftp; settings.ftp = Math.round(old*1.025/5)*5; saveSettings(); C.adj = 100; C.recent = [];
        msg = `That's two key sessions that felt easy. Your FTP looks higher: I've raised it to ${settings.ftp} W (was ${old} W).`;
      } else { C.adj = Math.min(106, C.adj + 2); msg = `Great. Your next hard sessions are 2% harder (${C.adj}% of normal).`; }
    } else if (feel === 'easy'){ msg = "Easy is good to hear, but you were a little under target, so I'll keep the targets where they are. Aim to hold them next time.";
    } else if (feel === 'hard' || feel === 'right'){
      if (C.adj < 100){ C.adj = Math.min(100, C.adj + 1); msg = `Good. I'm easing your targets back towards normal (${C.adj}%).`; }
      else msg = feel === 'right' ? "Perfect, that's exactly where it should be. No changes." : "Hard is right for a key session. No changes: keep the easy days easy.";
    }
  } else if (s){
    if (feel === 'hard' || feel === 'too'){ const nx = nextEasy(p.date); msg = "An easy ride shouldn't feel hard. That's often fatigue, poor sleep or illness." + (nx ? ` I've turned ${fmtDay(nx, {weekday:'long'})}'s ride into a recovery spin.` : ''); }
    else msg = 'Logged. Keep it up.';
  } else msg = feel === 'too' || feel === 'hard' ? "Logged. Take it easy tomorrow." : 'Logged.';
  // only real changes go in "What I've changed"; everything goes in the chat
  if (msg){ if (!/^(Logged|Perfect|Hard is right|Easy is good)/.test(msg)) note(msg); say(msg); }
  save(); return msg;
}
function nextEasy(after){
  for (let i = 1; i <= 3; i++){ const k = addDays(after, i), s = C.plan.days[k]; if (s && s.status === 'planned'){ if (s.key) { s.prevType = s.type; } s.type = 'recovery'; s.key = false; s.dur = Math.min(s.dur, 60); return k; } }
  return null;
}
// once a day: mark missed sessions, move a missed key session if there's room, and adjust next week's volume
function review(){
  if (!C.plan) return;
  const t = today(); let changed = false, old = 0;
  for (const [k, s] of Object.entries(C.plan.days).sort((x, y) => x[0] < y[0] ? -1 : 1)){
    if (k >= t || s.status !== 'planned' || s.type === 'race') continue;
    s.status = 'missed'; changed = true;
    if (daysBetween(k, t) > (s.type === 'ramp' ? 7 : 3)){ old++; continue; }   // long gone: no point rescheduling it now (the test gets a week)
    if (s.type === 'ramp'){   // the test matters: every target depends on it, so find it a day in the next week (twice at most)
      const tgt = (s.tries || 0) < 2 ? findSlot(t, addDays(t, 7), false) : null;
      if (tgt){ const old = C.plan.days[tgt]; C.plan.days[tgt] = {...s, status:'planned', movedFrom:k, tries:(s.tries || 0) + 1};
        note(`You missed the ramp test on ${fmtDay(k, {weekday:'long'})}, so I moved it to ${fmtDay(tgt, {weekday:'long', day:'numeric', month:'short'})}` + (old ? ` in place of the ${NAMES[old.type].toLowerCase()}.` : '.')); }
    } else if (s.key){
      const end = addDays(monday(k), 6), tgt = findSlot(addDays(t, 0), end, true);
      if (tgt){ const old = C.plan.days[tgt]; C.plan.days[tgt] = {...s, status:'planned', movedFrom:k, dur:Math.max(s.dur, old ? old.dur : 0)};
        note(`You missed ${fmtDay(k, {weekday:'long'})}'s ${NAMES[s.type].toLowerCase()}, so I moved it to ${fmtDay(tgt, {weekday:'long'})}` + (old ? ` in place of the ${NAMES[old.type].toLowerCase()}.` : '.')); }
      else note(`You missed ${fmtDay(k, {weekday:'long'})}'s ${NAMES[s.type].toLowerCase()}. There's no day left this week to fit it without two hard days in a row, so I've let it go: one missed session doesn't change much.`);
    }
  }
  if (old >= 3) note(`You've missed ${old} sessions while you were away. That's fine: life happens. If you've had a long break, press Change goal and I'll rebuild the plan from today.`);
  C.plan.weeks.forEach((w, i) => {
    const end = addDays(w.start, 6); if (w.evaluated || end >= t) return; w.evaluated = true; changed = true;
    const ds = Object.entries(C.plan.days).filter(([k]) => k >= w.start && k <= end && C.plan.days[k].type !== 'race');
    // every ride you did that week counts, not just the planned ones
    const plan = ds.reduce((a, [, s]) => a + s.dur, 0), done = minsIn(w.start, end);
    if (!plan) return; const ratio = done/plan; w.done = Math.round(ratio*100);
    const nx = C.plan.weeks[i + 1];
    if (nx && addDays(nx.start, 6) >= t && ratio < 0.6 && !nx.rec && nx.phase !== 'taper'){
      for (const [k, s] of Object.entries(C.plan.days)) if (k >= nx.start && k <= addDays(nx.start, 6) && s.status === 'planned' && k >= t && s.type !== 'ramp' && s.type !== 'race') s.dur = Math.max(30, Math.round(s.dur*0.85/15)*15);
      nx.hours = Math.round(nx.hours*0.85*4)/4;
      note(`In the week of ${fmtDay(w.start, {day:'numeric', month:'short'})} you rode ${Math.round(ratio*100)}% of the plan, so I've eased ${nx.start > t ? 'next' : 'this'} week by 15% to get you back on track rather than piling it on.`);
    }
  });
  if (changed) save();
}
// find a free or easy day between a and b for a key session, not next to another hard day
function findSlot(a, b, allowReplace, blocked = []){
  const avail = C.profile.days;
  const hardAt = k => { const s = C.plan.days[k]; return s && s.key && s.status !== 'missed' && s.status !== 'skipped'; };
  let best = null;
  for (let k = a; k <= b; k = addDays(k, 1)){
    if (blocked.includes(k) || isOff(k)) continue;
    const s = C.plan.days[k]; if (s && (s.key || s.status !== 'planned' || s.type === 'race')) continue;
    if (!s && !avail.includes(dow(k)) && !allowReplace) continue;
    if (hardAt(addDays(k, -1)) || hardAt(addDays(k, 1))) continue;
    if (s && s.type !== 'endurance' && s.type !== 'recovery') continue;
    if (!s && !avail.includes(dow(k))) continue;
    best = k; break;
  }
  return best;
}

/* ---------------- race prediction ---------------- */
const CDA = {hoods:0.32, drops:0.29, aero:0.25};
function predictTime(route, watts, cda, crr = 0.004, bikeKg = 9, vmax = 70){
  const m = settings.riderKg + bikeKg, g = 9.81, rho = 1.2, el = route.elev, step = 10;
  let t = 0;
  for (let i = 0; i + 1 < el.length && i*step < route.length; i++){
    const gr = (el[i + 1] - el[i])/step, th = Math.atan(gr);
    // power on climbs goes up a little and on descents down: riders ride like this, and it's faster for the same average
    const P = watts*(gr > 0.02 ? 1.06 : gr < -0.02 ? 0.85 : 1);
    let lo = 0.5, hi = 30; for (let j = 0; j < 32; j++){ const v = (lo + hi)/2, F = m*g*(Math.sin(th) + crr*Math.cos(th)) + 0.5*rho*cda*v*v; if (F*v > P) hi = v; else lo = v; }
    t += step/Math.min(lo, vmax/3.6);
  }
  return t;
}
// a mountain bike stage, from its distance and climbing: climbs of about 6% and descents of the same, the rest rolling.
// Dirt rolls much slower than tar (crr 0.010), you sit up (CdA 0.42), the bike weighs 13 kg and descents top out around 40 km/h.
function mtbStageTime(km, climb, watts){
  const n = Math.round(km*100), up = Math.min(n*0.45, climb/0.06/10), el = new Array(n + 1); let e = 0;
  // five climbs and descents spread through the stage
  for (let i = 0, c = 0; i <= n; i++){ el[i] = e; const ph = (i % (n/5))/(n/5), u = up/5/(n/5), d = u;
    if (ph < u) e += 0.6; else if (ph < u + d) e -= 0.6; else e += 0; }
  return predictTime({length:km*1000, elev:el}, watts, 0.42, 0.010, 13, 40);
}
function stageEst(){ const g = C.profile.goal, st = stagesOf(g), w = Math.round(settings.ftp*RACES[g.raceType].if);
  return st.map(([km, cl]) => Math.round(mtbStageTime(km, cl, w)/60)); }
function raceRoute(){ const g = C.profile.goal; return (g.routeId && ROUTES.find(r => r.id === g.routeId)) || null; }
function predict(){
  const p = C.profile, g = p && p.goal; if (!g || g.type !== 'race') return null;
  const rt = RACES[g.raceType], r = isMtb(g) ? null : raceRoute(), cda = CDA[p.position || 'aero'];
  if (isMtb(g)){
    const weeks = Math.max(0, daysBetween(today(), g.date)/7), gain = Math.min(0.05, 0.004*weeks), ftpR = Math.round(settings.ftp*(1 + gain)/5)*5;
    const wNow = Math.round(settings.ftp*rt.if), wRace = Math.round(ftpR*rt.if), st = stagesOf(g);
    const now = st.map(([km, c]) => mtbStageTime(km, c, wNow)), race = st.map(([km, c]) => mtbStageTime(km, c, wRace));
    return {rt, mtb:true, stages:st, wNow, wRace, ftpR, now, race, tNow:now.reduce((a, b) => a + b, 0), tRace:race.reduce((a, b) => a + b, 0), weeks};
  }
  const route = r || {length:rt.km*1000, elev:Array(rt.km*100 + 2).fill(0)};
  const weeks = Math.max(0, daysBetween(today(), g.date)/7);
  // a modest FTP gain if you follow the plan: about 0.4% a week, at most 5% (less for someone already well trained)
  const gain = Math.min(0.05, 0.004*weeks), ftpR = Math.round(settings.ftp*(1 + gain)/5)*5;
  const wNow = Math.round(settings.ftp*rt.if), wRace = Math.round(ftpR*rt.if);
  const tNow = predictTime(route, wNow, cda), tRace = predictTime(route, wRace, cda);
  let past = null; try { const rr = r && JSON.parse(localStorage.getItem('trailrun-race-' + r.id) || 'null'); if (rr) past = rr.time; } catch (e) {}
  return {rt, route:r, wNow, wRace, ftpR, tNow, tRace, past, cda, flat:!r, weeks};
}

/* ---------------- moving sessions, and the chat ---------------- */
function move(from, to, opts = {}){
  const s = C.plan.days[from]; if (!s) return {ok:false, msg:`There's nothing planned on ${fmtDay(from, {weekday:'long'})}.`};
  if (s.status === 'done') return {ok:false, msg:`You've already done ${fmtDay(from, {weekday:'long'})}'s ride.`};
  if (to < today()) return {ok:false, msg:"I can't move a session into the past."};
  const other = C.plan.days[to], g = C.profile.goal;
  if (s.type === 'race') return {ok:false, msg:"I can't move race day. If the date changed, press Change goal and I'll rebuild the plan around it."};
  if (other && other.type === 'race') return {ok:false, msg:"That's race day, so I'll leave it alone."};
  if (g.type === 'race' && to > g.date) return {ok:false, msg:"That's after your race, so I'll keep it before race day."};
  if (other && other.status === 'done') return {ok:false, msg:`You've already ridden on ${fmtDay(to, {weekday:'long'})}. Pick another day.`};
  let extra = '';
  if (C.plan.off) delete C.plan.off[to];   // you asked for this day, so it's a riding day again
  if (opts.busyFrom) setOff(from);
  C.plan.days[to] = {...s, status:'planned', movedFrom:from};
  if (other && other.status === 'planned' && !opts.busyFrom){ C.plan.days[from] = {...other, movedFrom:to}; extra = ` and moved ${fmtDay(to, {weekday:'long'})}'s ${NAMES[other.type].toLowerCase()} to ${fmtDay(from, {weekday:'long'})}`; }
  else {
    delete C.plan.days[from];
    if (other && other.status === 'planned'){   // the day you can't ride gets nothing, so find the displaced ride a home
      const end = addDays(monday(to), 6), slot = findFree(today() > monday(to) ? today() : monday(to), end, [from, to]);
      if (slot){ C.plan.days[slot] = {...other, movedFrom:to}; extra = `, and moved ${fmtDay(to, {weekday:'long'})}'s ${NAMES[other.type].toLowerCase()} to ${fmtDay(slot, {weekday:'long'})}`; }
      else extra = `, and dropped ${fmtDay(to, {weekday:'long'})}'s ${NAMES[other.type].toLowerCase()} because there's no free day left this week`;
    }
    extra += `, and made ${fmtDay(from, {weekday:'long'})} a rest day`;
  }
  const hardAt = k => { const x = C.plan.days[k]; return x && x.key && x.status === 'planned'; };
  const warn = s.key && (hardAt(addDays(to, -1)) || hardAt(addDays(to, 1))) ? ' Heads up: that puts two hard days back to back, so ride the second one by feel.' : ' Your week stays balanced.';
  save();
  return {ok:true, msg:`Sure. I moved your ${NAMES[s.type].toLowerCase()} to ${fmtDay(to, {weekday:'long', day:'numeric', month:'short'})}${extra}.${warn}`};
}
// a free day you told me you can ride on (never one you didn't pick)
function findFree(a, b, blocked){ for (let k = a; k <= b; k = addDays(k, 1)) if (!blocked.includes(k) && !isOff(k) && !C.plan.days[k] && C.profile.days.includes(dow(k))) return k; return null; }
const TYPEWORDS = [['over-under', 'overunder'], ['over under', 'overunder'], ['overunder', 'overunder'], ['sweet spot', 'sweetspot'], ['sweetspot', 'sweetspot'], ['threshold', 'threshold'], ['vo2', 'vo2'],
  ['tempo', 'tempo'], ['race pace', 'racepace'], ['race-pace', 'racepace'], ['long', 'long'], ['endurance', 'endurance'], ['recovery', 'recovery'], ['ramp', 'ramp'], ['test', 'ramp'], ['opener', 'opener']];
function parseDays(txt, ref){
  const out = [], base = ref || today(), mon = monday(base);
  const re = /\b(today|tonight|tomorrow|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|(\d{1,2})(?:st|nd|rd|th)?(?:\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)?|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2}))\b/gi;
  let m; const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  while ((m = re.exec(txt))){
    const w = m[1].toLowerCase(); let k = null;
    if (w === 'today' || w === 'tonight') k = today(); else if (w === 'tomorrow') k = addDays(today(), 1);
    else if (m[2] || m[5]){ const day = +(m[2] || m[5]), mo = (m[3] || m[4] || '').slice(0, 3).toLowerCase();
      if (!mo && !/(st|nd|rd|th)$/i.test(w)) continue;
      const d = dparse(today()); let mi = mo ? MON.indexOf(mo) : d.getMonth(); let y = d.getFullYear(); let c = new Date(y, mi, day); if (dkey(c) < addDays(today(), -7)) c = new Date(y + (mo ? 1 : 0), mo ? mi : mi + 1, day); k = dkey(c); }
    else { const i = DOW.findIndex(x => w.startsWith(x.toLowerCase())); k = addDays(mon, i); if (k < today() && !/last/.test(txt)) k = addDays(k, 7); }
    out.push({k, at:m.index, word:w});
  }
  return out;
}
function describe(k){
  const s = C.plan.days[k]; const day = fmtDay(k, {weekday:'long', day:'numeric', month:'short'});
  if (!s) return `${day} is a rest day.`;
  if (s.type === 'race') return `${day} is race day! ${why(s)}`;
  const d = makeDef(k); return `${day}: ${d.name} (${fmtDur(s.dur)} · ${d.kind}${d.sub ? ' · ' + d.sub : ''}).` + (s.status === 'done' ? ' Done ✓' : '');
}
// fit the rest of a week into `target` minutes: trim easy riding first, then key sessions, and only then drop easy days
function fitWeek(wk, target){
  const end = addDays(wk, 6), t = today();
  const ds = Object.keys(C.plan.days).filter(k => k >= wk && k <= end && k >= t).map(k => [k, C.plan.days[k]]).filter(([, s]) => s.status === 'planned' && s.type !== 'race' && s.type !== 'ramp');
  const fixedMin = Object.keys(C.plan.days).filter(k => k >= wk && k <= end && k >= t).map(k => C.plan.days[k]).filter(s => s.status === 'planned' && s.type === 'ramp').reduce((a, s) => a + s.dur, 0);
  const tot = () => fixedMin + ds.reduce((a, [, s]) => a + (s.status === 'planned' ? s.dur : 0), 0);
  const before = tot(), dropped = [];
  const floor = s => s.key ? 45 : s.type === 'long' || s.type === 'longrp' ? 60 : 30;
  // 1) easy rides, longest first, 15 minutes at a time; 2) key sessions; 3) drop recovery then endurance rides
  for (const pass of [s => !s.key, s => s.key]){
    let guard = 200;
    while (tot() > target && guard--){
      const c = ds.filter(([, s]) => s.status === 'planned' && pass(s) && s.dur - 15 >= floor(s)).sort((x, y) => y[1].dur - x[1].dur)[0];
      if (!c) break; c[1].dur -= 15;
    }
  }
  for (const ty of ['recovery', 'endurance']) for (const [k, s] of ds){ if (tot() <= target) break; if (s.type === ty && s.status === 'planned'){ s.status = 'skipped'; s.skipNote = 'short week'; dropped.push(fmtDay(k, {weekday:'long'})); } }
  return {before, after:tot(), dropped};
}
function scaleFor(k){ return C.adj - (C.ease && k >= C.ease.from && k <= C.ease.until ? C.ease.by : 0); }
const cap = x => x ? x[0].toUpperCase() + x.slice(1) : x;
function chat(txt){
  C.chat.push({who:'you', text:txt, t:Date.now()});
  const t = txt.toLowerCase().replace(/[’‘]/g, "'").trim(); let reply = '';
  const days = parseDays(t, UI.week || today());
  const typeHit = TYPEWORDS.find(([w]) => t.includes(w));
  const findType = (ty, from = today()) => { const end = addDays(monday(UI.week || today()), 13);
    for (let k = from; k <= end; k = addDays(k, 1)){ const s = C.plan.days[k]; if (s && s.status === 'planned' && (s.type === ty || (ty === 'long' && s.type === 'longrp'))) return k; } return null; };
  // the session you're looking at in the calendar, or the next one coming up
  const focus = (not = null) => { const sel = UI.sel && C.plan && C.plan.days[UI.sel]; if (sel && sel.status === 'planned' && UI.sel >= today() && UI.sel !== not) return UI.sel;
    for (let k = today(), i = 0; i < 14; i++, k = addDays(k, 1)){ const s = C.plan && C.plan.days[k]; if (s && s.status === 'planned' && s.type !== 'race' && k !== not) return k; } return null; };
  const busy = /(wedding|away|busy|travel|work(ing)?\b|can'?t|cannot|won'?t|unable|not able|no time|party|funeral|holiday|out of town|trip|visitors|family)/.test(t);
  const hrs = (t.match(/(\d+(?:\.\d+)?)\s*(?:h|hours?|hrs?)\b/) || [])[1], mins = (t.match(/(\d{2,3})\s*(?:m|mins?|minutes?)\b/) || [])[1];
  const anHour = /\b(an|one) hour\b/.test(t) ? 60 : /\bhalf an hour\b/.test(t) ? 30 : /\b(an|one) hour and a half\b|\b1\.5 hours?\b/.test(t) ? 90 : null;
  const dayMins = mins ? +mins : /hour and a half/.test(t) ? 90 : /half an hour/.test(t) ? 30 : hrs && !/week/.test(t) ? Math.round(+hrs*60) : anHour;
  if (!C.plan) reply = "Let's set up your plan first: fill in your goal and press Build my plan.";
  else if (/\b(help|what can you)\b/.test(t)) reply = "You can ask me things like: “I'm away on Saturday, move my long ride to Sunday”, “move Tuesday to Wednesday”, “swap Tuesday and Thursday”, “skip today”, “I only have 45 minutes tomorrow”, “I only have 3 hours this week”, “I'm sick”, “I'm tired”, “make this week easier”, “my FTP is 240”, “what's on tomorrow?”, “why this session?” or “predict my race”. I'm a simple coach that runs on this device, so short, plain sentences work best.";
  else if (/\bftp\b/.test(t) && /\b\d{2,3}\b/.test(t) && !/predict/.test(t)){ const v = +t.match(/\b(\d{2,3})\b/)[1];
    if (v < 80 || v > 500) reply = "That FTP looks out of range: give me a number between 80 and 500 watts.";
    else { const old = settings.ftp; settings.ftp = Math.round(v); saveSettings(); const f = $('#sFtp'); if (f) f.value = settings.ftp; C.adj = 100; C.recent = []; reply = `Done. FTP ${old} → ${settings.ftp} W, and every target in your plan now uses it.`; note(reply); } }
  else if (/\b(sick|ill|flu|a cold|the cold|covid|injur\w*|exhausted|tired|wrecked|sore|fatigued|knackered|shattered)\b/.test(t)){
    const ill = /\b(sick|ill|flu|a cold|the cold|covid|injur\w*)\b/.test(t); const changed = [];
    for (let i = 0; i < (ill ? 3 : 2); i++){ const k = addDays(today(), i), s = C.plan.days[k]; if (!s || s.status !== 'planned' || s.type === 'race') continue;
      if (ill){ C.plan.days[k] = {...s, status:'skipped', skipNote:'unwell'}; changed.push(fmtDay(k, {weekday:'long'}) + ' off'); }
      else if (s.type === 'ramp'){ const slot = findSlot(addDays(k, 2), addDays(k, 8), false, [k]); if (slot){ const o = C.plan.days[slot]; C.plan.days[slot] = {...s, movedFrom:k}; C.plan.days[k] = o && o.type !== 'ramp' ? {...o, type:'recovery', key:false, dur:Math.min(o.dur, 45)} : {type:'recovery', dur:30, key:false, status:'planned'}; changed.push(`the ramp test moves to ${fmtDay(slot, {weekday:'long'})} (a test when you're tired gives a low FTP)`); }
        else changed.push(`I couldn't find a better day for ${fmtDay(k, {weekday:'long'})}'s ramp test, so only do it if you feel fresh: a tired test gives a low FTP`); }
      else if (s.type !== 'recovery'){ if (s.key){ s.prevType = s.type; s.key = false; } s.type = 'recovery'; s.dur = Math.min(s.dur, 60); changed.push(fmtDay(k, {weekday:'long'}) + ' is now a recovery spin'); } }
    reply = ill ? `Sorry to hear that. Rest is the training now: ${changed.length ? changed.join(', ') : 'nothing to change in the next few days'}. Only ride again once you've had a day without symptoms, and start easy. Tell me when you're back and I'll pick up the plan.`
      : `Let's back off. ${changed.length ? cap(changed.join(', ')) + '.' : 'Nothing hard is planned in the next two days anyway.'} If you're still tired after that, tell me and I'll ease the week.`;
    note(reply);
  }
  else if (/\b(skip|cancel|miss)\b/.test(t)){ const k = (days[0] && days[0].k) || (typeHit && findType(typeHit[1])) || (/\b(this|it)\b/.test(t) && focus()) || today(), s = C.plan.days[k];
    if (!s || s.status !== 'planned') reply = `There's nothing planned to skip on ${fmtDay(k, {weekday:'long'})}.`;
    else if (s.type === 'race') reply = "That's race day. If your race changed, press Change goal and I'll rebuild the plan.";
    else { s.status = 'skipped'; if (busy) setOff(k); const slot = s.key ? findSlot(addDays(k, 1), addDays(monday(k), 6), true) : null;
      if (slot){ const old = C.plan.days[slot]; C.plan.days[slot] = {...s, status:'planned', movedFrom:k, dur:Math.max(s.dur, old ? old.dur : 0)}; reply = `Skipped. It's a key session, so I moved it to ${fmtDay(slot, {weekday:'long'})}` + (old ? ` in place of the ${NAMES[old.type].toLowerCase()}.` : '.'); }
      else reply = `Skipped ${fmtDay(k, {weekday:'long'})}'s ${NAMES[s.type].toLowerCase()}.` + (s.key ? " There's no good day left this week to fit it in without two hard days in a row, so we'll leave it." : ''); note(reply); } }
  else if (dayMins && !/\bweek\b/.test(t) && /\b(only|just|have|got)\b/.test(t)){
    // "I only have 45 minutes tomorrow": shorten that day's session, keeping its hard part if it fits
    const k = (days[0] && days[0].k) || (/\btoday\b/.test(t) ? today() : focus()), s = k && C.plan.days[k];
    if (!s || s.status !== 'planned' || s.type === 'race') reply = k ? `There's nothing planned on ${fmtDay(k, {weekday:'long'})}, so no changes needed.` : "Which day? For example: “I only have 45 minutes tomorrow”.";
    else if (s.type === 'ramp') reply = dayMins >= 35 ? `The ramp test only takes about 30 minutes, so it fits.` : "The ramp test needs about 30 minutes. Shall I move it? Try “move the test to Thursday”.";
    else if (dayMins >= s.dur) reply = `${fmtDay(k, {weekday:'long'})}'s ${NAMES[s.type].toLowerCase()} is ${fmtDur(s.dur)}, so it already fits.`;
    else { const m = Math.max(30, Math.round(dayMins/5)*5), old = s.dur; s.dur = m; if (s.key && m < 45){ s.prevType = s.type; s.type = s.type === 'longrp' ? 'endurance' : 'tempo'; s.key = HARD.has(s.type); }
      const d = makeDef(k); reply = `Done. ${fmtDay(k, {weekday:'long'})} is now ${fmtDur(m)} (was ${fmtDur(old)}): ${d.name}${d.sub ? ', ' + d.sub : ''}.`; note(reply); }
  }
  else if (/\b(move|swap|switch|shift|reschedul\w*|instead|change)\b/.test(t) || (busy && days.length)){
    let to = null, from = null, offDay = null;
    const toM = t.match(/\b(?:to|until|till)\s+(?:the\s+|next\s+)?(today|tomorrow|\w+day|\w{3}\b|\d{1,2}(?:st|nd|rd|th)?)/);
    if (toM){ const d = days.find(x => x.at >= t.indexOf(toM[0])); if (d) to = d.k; }
    if (!to && /instead/.test(t) && days.length) to = days[days.length - 1].k;
    if (!to && !busy && days.length >= 2 && /\b(swap|switch|and)\b/.test(t)) to = days[1].k;   // "swap Tuesday and Thursday"
    const rest = days.filter(x => x.k !== to);
    if (busy && rest.length){ offDay = rest[0].k; const s = C.plan.days[offDay];
      from = s && s.status === 'planned' ? offDay : typeHit ? findType(typeHit[1]) : offDay; }
    else if (typeHit) from = findType(typeHit[1]) || (rest[0] && rest[0].k);
    else if (rest.length) from = rest[0].k;
    else from = focus(to);   // "move it to Sunday": the session you're looking at
    if (offDay && offDay !== from){ setOff(offDay); }
    if (from && !to && busy){ const s = C.plan.days[from]; setOff(from);
      if (!s || s.status !== 'planned'){ save(); reply = `Noted: I'll keep ${fmtDay(from, {weekday:'long'})} free. Nothing was planned then anyway.`; }
      else { const end = addDays(monday(from), 6);
        to = s.key ? (findSlot(today(), end, true, [from]) || findFree(today(), end, [from])) : findFree(today(), end, [from]); if (!to){ s.status = 'skipped'; s.skipNote = 'busy'; save(); reply = `There's no free day left this week, so I've cancelled ${fmtDay(from, {weekday:'long'})}'s ${NAMES[s.type].toLowerCase()}. Enjoy it!`; note(reply); } } }
    // "move Tuesday to Wednesday" means the Wednesday of that same week, not an earlier one
    if (from && to && to < from && monday(to) < monday(from) && days.some(x => x.k === to && /^[a-z]/.test(x.word) && !/today|tomorrow/.test(x.word))) while (monday(to) < monday(from)) to = addDays(to, 7);
    if (!reply){
      if (!from || !to) reply = "Which day should I move, and to which day? For example: “move Saturday to Sunday”.";
      else if (from === to) reply = "That's the same day.";
      else { const r = move(from, to, {busyFrom:busy}); reply = r.msg; if (r.ok){ note(reply); UI.sel = to; } }
    }
  }
  else if (/\b(easier|lighter|less|reduce|cut back|cut|shorter)\b/.test(t) || (hrs && /\bweek\b/.test(t))){
    const wk = monday(UI.week || today()), end = addDays(wk, 6), ridden = minsIn(wk, end);
    if (hrs){ const target = Math.max(0, Math.round(+hrs*60 - ridden)), r = fitWeek(wk, target);
      if (r.before <= target) reply = `That fits already: the rest of this week is ${fmtDur(r.before)}${ridden ? `, on top of the ${fmtDur(ridden)} you've ridden` : ''}. No changes.`;
      else { reply = `Done. The rest of this week is now ${fmtDur(r.after)} (was ${fmtDur(r.before)})${ridden ? `, plus the ${fmtDur(ridden)} you've already ridden` : ''}. I shortened the easy riding first and kept the hard sessions` + (r.dropped.length ? `, and dropped the easy ride on ${r.dropped.join(' and ')}` : '') + '.' + (r.after > target + 10 ? ` That's as short as I can make it while keeping the sessions that matter most: skip one if you need to.` : ''); note(reply); } }
    else { const r = fitWeek(wk, Math.round((Object.keys(C.plan.days).filter(k => k >= wk && k <= end && k >= today() && C.plan.days[k].status === 'planned').reduce((a, k) => a + C.plan.days[k].dur, 0))*0.8));
      C.ease = {from:today(), until:end, by:4};
      reply = `Done. The rest of this week is ${fmtDur(r.after)} (was ${fmtDur(r.before)}), and the hard parts are 4% gentler until Sunday. Next week goes back to normal.`; note(reply); }
  }
  else if (/\b(harder|tougher|push me|more intense)\b/.test(t)){ C.adj = Math.min(106, C.adj + 2); reply = `Done. Your hard sessions are now ${C.adj}% of normal. If they start feeling too much, tell me.`; note(reply); }
  else if (/\b(predict|race|how fast|finish time|split)\b/.test(t)){ const pr = predict();
    reply = !pr ? "Set a race as your goal and I'll predict your bike split." : pr.mtb ? `At your FTP today (${settings.ftp} W), riding at about ${pr.wNow} W: ` + pr.stages.map(([km, c], i) => `stage ${i + 1} (${km} km, ${c} m up) about ${fmtTime(pr.now[i])}`).join(', ') + `, ${fmtTime(pr.tNow)} in all. Following the plan to about ${pr.ftpR} W FTP: ${fmtTime(pr.tRace)}. Treat it as a rough guide: trail, stops and riding as a pair add time.` :
      `At your FTP today (${settings.ftp} W), holding ${pr.wNow} W (${Math.round(pr.rt.if*100)}% of FTP) gives about ${fmtTime(pr.tNow)} for ${pr.route ? 'the ' + pr.route.name + ' course' : 'a flat ' + pr.rt.km + ' km course'}. If you follow the plan, I'd expect your FTP near ${pr.ftpR} W by race day: that's ${pr.wRace} W and about ${fmtTime(pr.tRace)}.` + (pr.past ? ` Your last race on this course was ${fmtTime(pr.past)}.` : ''); }
  else if (/\bwhy\b/.test(t)){ const k = (days[0] && days[0].k) || UI.sel || today(), s = C.plan.days[k]; reply = s ? `${s.type === 'race' ? 'Race day' : sessName(s)}: ${why({...s, phase:sessCtx(k).phase})}` : 'That day is a rest day: rest is when the fitness from your training actually builds.'; }
  else if (days.length || /\b(what|plan|next|today|tomorrow|week)\b/.test(t)){
    if (days.length) reply = days.map(d => describe(d.k)).join(' ');
    else if (/\bweek\b/.test(t)){ const wk = monday(today()); const parts = []; for (let i = 0; i < 7; i++){ const k = addDays(wk, i), s = C.plan.days[k]; if (s) parts.push(`${DOW[i]} ${s.type === 'race' ? 'race' : fmtDur(s.dur) + ' ' + NAMES[s.type].toLowerCase()}${s.status !== 'planned' ? ' (' + s.status + ')' : ''}`); } reply = 'This week: ' + (parts.join(', ') || 'rest') + '.'; }
    else { const k = focus(); reply = k ? 'Next up: ' + describe(k) : 'Nothing planned in the next two weeks.'; }
  }
  else reply = "I didn't catch that. I'm a simple coach that runs on this device, so try phrases like “move Saturday to Sunday”, “skip today”, “I'm tired”, “I only have 3 hours this week” or “predict my race”. Type help for more.";
  say(reply); save(); return reply;
}

/* ---------------- UI ---------------- */
const UI = {week:null, sel:null};
function el(html){ const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }
function mount(){
  document.head.appendChild(el(`<style>
#coach .card{width:min(1180px,97vw);padding:20px 22px}
.cgrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:16px}
@media (max-width:900px){.cgrid{display:flex;flex-direction:column;gap:14px}.cgrid > div{display:contents}.cgrid .cbox + .cbox{margin-top:0}
  .cgoal{order:1}.cwk{order:2}.csess{order:3}.cchatbox{order:4}.cnotesbox{order:5}.cfit{order:6}.pred{order:7}}
@media (max-width:480px){#coach .card{padding:14px 12px}.cbox{padding:12px}.cweek{gap:2px;padding:8px 4px}.cday{min-height:84px}.cday .dn{font-size:17px}.cgoal h2{font-size:21px}}
.cbox{background:#0e161f;border:1px solid var(--line);border-radius:16px;padding:14px 16px}
.cbox + .cbox{margin-top:14px}
.cgoal{background:radial-gradient(120% 140% at 100% 0%,rgba(56,198,168,.22),transparent 60%),#0e161f}
.cgoal .road{font-size:13px;color:var(--mute)}.cgoal h2{margin:2px 0 6px;font-size:24px;line-height:1.15}
.chead{display:flex;align-items:center;gap:10px}.chead .grow{flex:1}
.ck{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--mute)}
.cacc{color:#c8e64a}
.ib{background:none;border:1px solid var(--line);border-radius:9px;width:32px;height:32px;color:var(--ink)}
.ib:disabled{opacity:.3}
.cweek{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-top:10px;background:#0a1118;border-radius:14px;padding:10px 8px}
.cday{border:1px solid transparent;border-radius:12px;padding:6px 2px 8px;text-align:center;background:none;color:var(--ink);display:flex;flex-direction:column;align-items:center;gap:4px;min-height:96px}
.cday:hover{background:rgba(255,255,255,.04)}
.cday.sel{border-color:rgba(200,230,74,.6);background:rgba(200,230,74,.06)}
.cday .dl{font-size:11px;color:var(--mute)}.cday .dn{font-size:19px;font-weight:700}.cday.today .dn{color:#c8e64a}
.cday .bars{display:flex;gap:3px;height:10px;align-items:center}.cday .bars i{display:block;width:12px;height:3px;border-radius:2px}
.cday .dd{font-size:11px;color:var(--mute);font-weight:600}.cday .dd.rest{color:#c8e64a}.cday .dd.off{color:#ff8a96}
.cday .st{font-size:11px;font-weight:700}.st.done{color:var(--acc2)}.st.missed,.st.skipped{color:#ff8a96}.st.partial{color:var(--warn)}
.cday.past{opacity:.55}
.csess .tag{font-size:12px;color:#b9a2ff}.csess h3{margin:4px 0 2px!important;font-size:19px!important;text-transform:none!important;letter-spacing:0!important;color:var(--ink)!important}
.csess .meta{color:var(--mute);font-size:13px}
.csess .why{font-size:14px;line-height:1.5;color:#c9d4de;margin:10px 0}
.csess canvas{width:100%;height:90px;display:block;margin:6px 0}
.steps{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.steps .stp{display:flex;align-items:center;gap:10px;background:#0a1118;border-radius:10px;padding:7px 10px;font-size:13px}
.steps .stp i{width:4px;align-self:stretch;border-radius:2px}
.steps .stp .t{flex:1}.steps .stp b{font-variant-numeric:tabular-nums}
.steps .rep{border-left:2px solid rgba(255,255,255,.12);margin-left:6px;padding-left:8px;display:flex;flex-direction:column;gap:4px}
.steps .rh{font-size:12px;color:var(--mute);font-weight:700;margin:2px 0 0 6px}
.cact{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.cact select{background:#0a1118;color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:8px}
.cchat{display:flex;flex-direction:column;gap:8px;max-height:280px;overflow:auto;padding-right:4px;margin:8px 0}
.msg{max-width:88%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45}
.msg.coach{background:#16212c;align-self:flex-start;border-top-left-radius:4px}
.msg.you{background:rgba(185,162,255,.16);align-self:flex-end;border-top-right-radius:4px}
.msg .who{font-size:11px;color:var(--mute);display:block;margin-bottom:2px}
.cin{display:flex;gap:8px}.cin input{flex:1;background:#0a1118;border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:10px 12px;font:inherit}
.sugg{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.sugg button{background:none;border:1px solid var(--line);border-radius:999px;padding:4px 10px;font-size:12px;color:var(--mute)}
.cstats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px}
.cstats div{background:#0a1118;border-radius:10px;padding:8px 10px}.cstats b{display:block;font-size:20px;font-variant-numeric:tabular-nums}.cstats span{font-size:11px;color:var(--mute)}
.cnotes{font-size:13px;color:#c9d4de;margin:6px 0 0;padding-left:18px}.cnotes li{margin:3px 0}
.cform{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media (max-width:700px){.cform{grid-template-columns:1fr}}
.cform label{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--mute)}
.cform input,.cform select{background:#0a1118;border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:9px 10px;font:inherit}
.dpick{display:flex;gap:6px;flex-wrap:wrap}.dpick button{border:1px solid var(--line);background:#0a1118;border-radius:9px;padding:7px 9px;font-size:13px}
.dpick button.on{background:rgba(200,230,74,.15);border-color:#c8e64a;color:#e8f6a8}
.goalpick{display:flex;gap:8px;grid-column:1/-1}.goalpick button{flex:1;text-align:left;border:1px solid var(--line);background:#0a1118;border-radius:12px;padding:10px 12px}
.goalpick button.on{border-color:#38c6a8;background:rgba(56,198,168,.1)}.goalpick b{display:block;font-size:15px}.goalpick span{font-size:12px;color:var(--mute)}
.feel{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.pred b{font-size:26px}
.ptab{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px;font-variant-numeric:tabular-nums}.ptab td{padding:5px 6px;border-bottom:1px solid var(--line)}.ptab td:nth-child(n+3){text-align:right}
#pCoach{border-color:rgba(200,230,74,.35)}
</style>`));
  const pill = el(`<button class="pill ride-only" id="pCoach" title="Your training plan and coach">🧭 Coach</button>`);
  $('#pSet').insertAdjacentElement('beforebegin', pill);
  pill.onclick = open;
  document.body.appendChild(el(`<div class="modal hidden" id="coach"><div class="card"><div id="coachBody"></div></div></div>`));
  $('#coach').addEventListener('click', e => { if (e.target.id === 'coach') close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#coach').classList.contains('hidden')) close(); });
}
function open(){ review();
  if (C.plan){ const ws = C.plan.weeks, m = monday(today()); if (!UI.week || !weekOf(UI.week)) UI.week = weekOf(m) ? m : m < ws[0].start ? ws[0].start : ws[ws.length - 1].start;
    if (!UI.sel) UI.sel = weekOf(m) ? today() : Object.keys(C.plan.days).sort().find(k => k >= UI.week) || UI.week; }
  render(); $('#coach').classList.remove('hidden'); seedLoads(); }
function close(){ $('#coach').classList.add('hidden'); }
function render(){
  const body = $('#coachBody');
  if (!C.plan || UI.editing){ body.innerHTML = setupHTML(); wireSetup(); return; }
  const p = C.profile, g = p.goal, wk = weekOf(UI.week) || weekOf(C.plan.weeks[0].start), n = C.plan.weeks.length;
  const goalTitle = g.type === 'race' ? esc(g.name || RACES[g.raceType].name) : 'Fitness and FTP<br>without a race';
  const lastWk = C.plan.weeks[n - 1], over = addDays(lastWk.start, 6) < today() || (g.type === 'race' && g.date < today()), notYet = C.plan.weeks[0].start > today();
  const fit = fitness(), pr = predict();
  body.innerHTML = `
  <div class="chead" style="margin-bottom:12px"><h2 class="grow" style="margin:0">Coach</h2>
    <button class="btn" id="cEdit">Change goal</button><button class="btn" id="cClose">✕ Close</button></div>
  <div class="cgrid">
   <div>
    <div class="cbox cgoal"><div class="road">Your road to</div><h2>${goalTitle}</h2>
      <div class="ck">${g.type === 'race' ? fmtDay(g.date, {weekday:'short', day:'numeric', month:'short', year:'numeric'}) + ' · ' + Math.max(0, daysBetween(today(), g.date)) + ' days to go · ' : ''}${p.hours} h a week · ${p.days.map(d => DOW[d]).join(', ')}</div>
      ${over ? `<p class="sub" style="margin:10px 0 0;color:#e8f6a8">${g.type === 'race' ? 'Race done: well raced!' : 'Your plan is finished: well done.'} Press Change goal to set the next one. A week of easy riding first does no harm.</p>` : ''}
      ${notYet ? `<p class="sub" style="margin:10px 0 0">Your plan starts on Monday ${fmtDay(C.plan.weeks[0].start, {day:'numeric', month:'short'})}. Until then, ride as you like.</p>` : ''}
      <div class="chead" style="margin-top:14px"><div class="grow"><b>Week ${wk.idx + 1} of ${n}</b><div class="ck cacc" style="text-transform:none;letter-spacing:0">${wk.start === monday(today()) ? 'Current week · ' : ''}${PHASE[wk.rec && wk.phase !== 'rec' ? 'rec' : wk.phase].name}</div></div></div>
      <canvas id="cPlanCv" style="width:100%;height:120px;display:block;margin-top:6px;cursor:pointer"></canvas>
    </div>
    <div class="cbox cfit"><div class="ck">Fitness, from your rides in TrailRun</div>
      <div class="cstats"><div><b>${settings.ftp}</b><span>FTP (W)</span></div><div><b>${fit.ctl}</b><span>Fitness</span></div><div><b>${fit.atl}</b><span>Fatigue</span></div><div><b style="color:${fit.tsb >= 5 ? 'var(--acc2)' : fit.tsb <= -20 ? '#ff8a96' : 'var(--ink)'}">${fit.tsb > 0 ? '+' : ''}${fit.tsb}</b><span>Form</span></div></div>
      <p class="sub" style="margin:8px 0 0;font-size:12px">${C.adj !== 100 ? `Hard sessions are set to <b>${C.adj}%</b> of normal, based on how your recent ones went. ` : ''}Fitness is your 6-week training load, fatigue the last week's, and form the difference. Counted from every ride you finish here.</p>
    </div>
    ${pr && pr.mtb ? `<div class="cbox pred"><div class="ck">Race prediction · ${pr.stages.length} stages · riding time</div>
      <div class="cstats" style="grid-template-columns:repeat(2,1fr)"><div><b>${fmtTime(pr.tNow)}</b><span>Today · ${pr.wNow} W</span></div><div><b style="color:#c8e64a">${fmtTime(pr.tRace)}</b><span>Race day if you follow the plan · ${pr.wRace} W</span></div></div>
      <table class="ptab">${pr.stages.map(([km, c], i) => `<tr><td>Stage ${i + 1}</td><td>${km} km · ${c.toLocaleString('en-GB')} m up</td><td>${fmtTime(pr.now[i])}</td><td style="color:#c8e64a">${fmtTime(pr.race[i])}</td></tr>`).join('')}</table>
      <p class="sub" style="margin:8px 0 0;font-size:12px">Holding about ${Math.round(pr.rt.if*100)}% of FTP each day on a mountain bike at ${settings.riderKg} kg, from each stage's distance and climbing. It's a rough guide: singletrack, mud, heat, stops and riding with your partner can easily add an hour a day. Use it to plan your food and pacing, not as a target.</p></div>` : ''}
    ${pr && !pr.mtb ? `<div class="cbox pred"><div class="ck">Race prediction · ${esc(pr.route ? pr.route.name : pr.rt.km + ' km flat course')}</div>
      <div class="cstats" style="grid-template-columns:repeat(${pr.past ? 3 : 2},1fr)"><div><b>${fmtTime(pr.tNow)}</b><span>Today · ${pr.wNow} W</span></div><div><b style="color:#c8e64a">${fmtTime(pr.tRace)}</b><span>Race day if you follow the plan · ${pr.wRace} W</span></div>${pr.past ? `<div><b>${fmtTime(pr.past)}</b><span>Your last race here</span></div>` : ''}</div>
      <p class="sub" style="margin:8px 0 0;font-size:12px">Holding ${Math.round(pr.rt.if*100)}% of FTP, the usual ${pr.rt.name} target, on ${p.position === 'hoods' ? 'the hoods' : p.position === 'drops' ? 'the drops' : 'aero bars'} at ${settings.riderKg} kg. Race-day FTP assumes about ${Math.round((pr.ftpR/settings.ftp - 1)*100)}% gain from the plan. ${pr.flat ? 'Import the course GPX and pick it in Change goal for a prediction on the real hills.' : 'Calculated over every hill of the real course.'} It's an estimate: wind, road surface and pacing change it.</p></div>` : ''}
    <div class="cbox cnotesbox"><div class="ck">What I've changed</div>${C.notes.length ? `<ul class="cnotes">${C.notes.slice(0, 5).map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>` : '<p class="sub" style="margin:6px 0 0">Nothing yet. I adjust your plan after each session, when you miss one, and at the end of each week.</p>'}</div>
   </div>
   <div>
    <div class="cbox cwk">${weekHTML(wk)}</div>
    <div class="cbox csess" id="cSess">${sessHTML(UI.sel)}</div>
    <div class="cbox cchatbox"><div class="chead"><div class="grow"><b>Coach</b> <span class="ck" style="text-transform:none;letter-spacing:0">· works offline on this device</span></div></div>
      <div class="cchat" id="cChat">${C.chat.slice(-30).map(m => `<div class="msg ${m.who}"><span class="who">${m.who === 'you' ? 'You' : 'Coach'}</span>${esc(m.text)}</div>`).join('')}</div>
      <form class="cin" id="cForm"><input id="cIn" placeholder="e.g. I'm at a wedding on Saturday, can I move my ride to Sunday?" autocomplete="off"><button class="btn primary">Send</button></form>
      <div class="sugg">${["What's on tomorrow?", 'Skip today', "I'm tired", 'Make this week easier', g.type === 'race' ? 'Predict my race' : 'Why this session?'].map(s => `<button type="button">${s}</button>`).join('')}</div>
    </div>
   </div>
  </div>`;
  wire(wk);
  requestAnimationFrame(() => { drawPlan($('#cPlanCv'), wk.idx); const cv = $('#cSessCv'), d = UI.sel && C.plan.days[UI.sel] && makeDef(UI.sel); if (cv && d) drawWorkout(cv, d); const ch = $('#cChat'); if (ch) ch.scrollTop = ch.scrollHeight; });
}
function intensityBars(s){
  if (!s) return '';
  const cols = s.type === 'race' ? ['#ff7a3d', '#ff7a3d', '#ff7a3d'] : HARD.has(s.type) ? (s.type === 'vo2' ? ['#ff8a3d', '#ff8a3d', '#ff8a3d'] : ['#ffcc4d', '#ffcc4d']) : s.type === 'recovery' ? ['#7d8a99'] : ['#4aa3ff'];
  return cols.map(c => `<i style="background:${c}"></i>`).join('');
}
function weekHTML(wk){
  const days = []; for (let i = 0; i < 7; i++) days.push(addDays(wk.start, i));
  const t = today(), tot = days.reduce((a, k) => { const s = C.plan.days[k]; return a + (s && s.type !== 'race' && s.status !== 'skipped' && s.status !== 'missed' ? s.dur : 0); }, 0);
  const first = C.plan.weeks[0].start, last = C.plan.weeks[C.plan.weeks.length - 1].start;
  const st = s => !s ? '' : s.status === 'done' ? '<span class="st done">✓ Done</span>' : s.status === 'partial' ? '<span class="st partial">◐ Part</span>' : s.status === 'missed' ? '<span class="st missed">Missed</span>' : s.status === 'skipped' ? '<span class="st skipped">Skipped</span>' : '';
  return `<div class="chead"><div class="grow"><span class="ck cacc" style="text-transform:none;letter-spacing:0">Week ${wk.idx + 1} of ${C.plan.weeks.length}</span> <span class="ck" style="text-transform:none;letter-spacing:0">· ${PHASE[wk.rec && wk.phase !== 'rec' ? 'rec' : wk.phase].name}${wk.done != null ? ' · you rode ' + wk.done + '%' : ''}</span>
      <div style="font-size:20px;font-weight:700;margin-top:2px">${fmtDay(wk.start, {day:'numeric', month:'short'})} – ${fmtDay(addDays(wk.start, 6), {day:'numeric', month:'short', year:'numeric'})}</div>
      <div class="ck" style="text-transform:none;letter-spacing:0">${({base:'Aerobic base', build:'Build: more intensity', peak:'Peak: race-specific', taper:'Taper: fresh for race day', rec:'Recovery'})[wk.rec ? 'rec' : wk.phase]} · target ${fmtDur(wk.hours*60)} · planned ${fmtDur(tot)}</div></div>
    <button class="ib" id="cPrev" ${wk.start <= first ? 'disabled' : ''}>‹</button><button class="ib" id="cNext" ${wk.start >= last ? 'disabled' : ''}>›</button></div>
  <div class="cweek">${days.map((k, i) => { const s = C.plan.days[k];
    return `<button class="cday${k === UI.sel ? ' sel' : ''}${k === t ? ' today' : ''}${k < t ? ' past' : ''}" data-k="${k}"><span class="dl">${DOW[i][0]}</span><span class="dn">${dparse(k).getDate()}</span>
      <span class="bars">${intensityBars(s && s.status !== 'skipped' ? s : null)}</span><span class="dd${s ? '' : isOff(k) ? ' off' : ' rest'}">${s ? (s.type === 'race' ? 'RACE' : s.type === 'ramp' ? 'TEST' : fmtDur(s.dur).replace(' min', 'm')) : isOff(k) ? 'BUSY' : 'REST'}</span>${st(s)}</button>`; }).join('')}</div>`;
}
function stepsHTML(steps, k){
  const sc = scaleFor(k), W = p => Math.round(settings.ftp*(p >= 76 ? p*sc/100 : p)/100);
  const one = s => `<div class="stp"><i style="background:${zoneCol((s.p[0] + s.p[1])/2)}"></i><span class="t">${esc(s.t)}</span><b>${fmtDur(s.d)}</b><span class="ck" style="text-transform:none;letter-spacing:0;min-width:92px;text-align:right">${s.p[0] === s.p[1] ? W(s.p[0]) : W(s.p[0]) + '–' + W(s.p[1])} W</span></div>`;
  return `<div class="steps">${steps.map(s => s.rep ? `<div class="rh">${s.rep}×</div><div class="rep">${s.items.map(one).join('')}${s.rest ? one(s.rest).replace('class="stp"', 'class="stp" style="opacity:.75"') : ''}</div>` : one(s)).join('')}</div>`;
}
function sessHTML(k){
  const s = k && C.plan.days[k];
  if (!s) return `<div class="tag">${fmtDay(k || today(), {weekday:'long', day:'numeric', month:'short'})}</div><h3>${isOff(k) ? 'Busy: no riding' : 'Rest day'}</h3><p class="why">${isOff(k) ? "You told me you can't ride today, so I'll keep it free." : 'Rest is when your body turns training into fitness. An easy walk is fine; keep the legs fresh for the next session.'}</p>
    ${k >= today() ? `<div class="cact"><button class="btn" id="cAddEasy">Add an easy ride here</button></div>` : ''}`;
  if (s.type === 'race'){ const g = C.profile.goal, st = stagesOf(g);
    return `<div class="tag">Race · ${st ? 'Mountain bike · stage ' + (s.stage + 1) + ' of ' + st.length : 'Bike'}</div><h3>${esc(g.name || RACES[g.raceType].name)}${st ? ' · Day ' + (s.stage + 1) : ''}</h3>${st ? `<div class="meta">${st[s.stage][0]} km · ${st[s.stage][1].toLocaleString('en-GB')} m of climbing · about ${fmtDur(s.dur)} of riding</div>` : ''}<p class="why">${why({...s, phase:'taper'})}</p>`; }
  const d = makeDef(k), r = s.result, t = today();
  const moveOpts = []; for (let i = 0; i < 7; i++){ const x = addDays(monday(k), i); if (x !== k && x >= t) moveOpts.push(`<option value="${x}">${fmtDay(x)}${C.plan.days[x] ? ' (swap)' : ''}</option>`); }
  return `<div class="tag">${s.key ? '◆ Key session' : 'Primary'} · Bike · ${fmtDay(k, {weekday:'short', day:'numeric', month:'short'})}${s.movedFrom ? ' · moved from ' + fmtDay(s.movedFrom, {weekday:'short'}) : ''}</div>
    <h3>${esc(d.name)}</h3><div class="meta">${fmtDur(s.dur)} · ${d.kind}${d.sub ? ' · ' + d.sub : ''} · ${wkTSS(d)} TSS</div>
    ${r ? `<p class="why" style="color:var(--acc2)">${s.status === 'done' ? '✓ Done' : '◐ Partly done'}: ${fmtDur(r.min)}, ${r.avg} W average, ${r.np} W normalised, ${r.tss} TSS${r.hit != null ? `, ${Math.round(r.hit*100)}% of target on the hard parts` : ''}${r.feel ? ` · felt ${({easy:'easy', right:'just right', hard:'hard', too:'too hard'})[r.feel]}` : ''}.</p>` : ''}
    <div class="ck" style="margin-top:10px">Why this session</div><p class="why" style="margin-top:4px">${d.why}</p>
    <canvas id="cSessCv"></canvas>
    ${d.steps ? stepsHTML(d.steps, k) : '<p class="sub">The target rises 20 W a minute from 100 W until you can\'t hold it.</p>'}
    <div class="cact">${s.status === 'planned' || s.status === 'missed' || s.status === 'skipped' ? `<button class="btn primary" id="cRide">▶ Ride this now</button>` : `<button class="btn" id="cRide">▶ Ride it again</button>`}
      ${s.status === 'planned' && moveOpts.length ? `<select id="cMoveTo"><option value="">Move to…</option>${moveOpts.join('')}</select>` : ''}
      ${s.status === 'planned' ? `<button class="btn" id="cSkip">Skip</button>` : ''}
      ${s.status === 'skipped' || s.status === 'missed' ? `<button class="btn" id="cRestore">Put it back</button>` : ''}</div>`;
}
function drawPlan(cv, cur){
  if (!cv) return; const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W*dpr; cv.height = H*dpr; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const ws = C.plan.weeks, n = ws.length, max = Math.max(...ws.map(w => w.hours), 1), top = 14, bot = 34, gap = Math.max(2, Math.min(8, W/n*0.25)), bw = (W - gap*(n - 1))/n, now = monday(today());
  ws.forEach((w, i) => {
    const h = (H - top - bot)*w.hours/max, x = i*(bw + gap), y = H - bot - h;
    c.globalAlpha = w.start < now ? 0.45 : 1; c.fillStyle = w.rec ? PHASE.rec.col : PHASE[w.phase].col;
    const r = Math.min(4, bw/2); c.beginPath(); c.roundRect ? c.roundRect(x, y, bw, h, r) : c.rect(x, y, bw, h); c.fill();
    if (i === cur){ c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.strokeRect(x - 1, y - 1, bw + 2, h + 2); }
    if (w.start === now){ c.globalAlpha = 1; c.fillStyle = '#c8e64a'; c.font = '600 9px system-ui'; c.textAlign = 'center'; c.fillText('NOW', Math.max(12, Math.min(W - 12, x + bw/2)), top - 3); c.setLineDash([2, 3]); c.strokeStyle = '#c8e64a'; c.beginPath(); c.moveTo(x + bw/2, top); c.lineTo(x + bw/2, H - bot); c.stroke(); c.setLineDash([]); }
  });
  c.globalAlpha = 1;
  // phase bar
  let i = 0; c.font = '10px system-ui'; c.textAlign = 'center';
  while (i < n){ const ph = ws[i].phase; let j = i; while (j + 1 < n && ws[j + 1].phase === ph) j++;
    const x0 = i*(bw + gap), x1 = j*(bw + gap) + bw; c.fillStyle = PHASE[ph].col; c.globalAlpha = 0.8; c.fillRect(x0, H - bot + 6, x1 - x0, 2); c.globalAlpha = 1;
    c.fillStyle = '#93a4b5'; const lab = ph === 'rec' ? 'R' : `${PHASE[ph].name} · ${j - i + 1} wk${j > i ? 's' : ''}`; if (c.measureText(lab).width < x1 - x0 + 6 || ph === 'rec') c.fillText(lab, (x0 + x1)/2, H - bot + 20); i = j + 1; }
  c.textAlign = 'left'; c.fillText(fmtDay(ws[0].start, {day:'numeric', month:'short'}), 0, H - 2); c.textAlign = 'right';
  c.fillText(C.profile.goal.type === 'race' ? fmtDay(C.profile.goal.date, {day:'numeric', month:'short'}) : fmtDay(addDays(ws[n - 1].start, 6), {day:'numeric', month:'short'}), W, H - 2);
  c.textAlign = 'center'; c.fillText('Planned hours per week', W/2, H - 2);
  cv.onclick = e => { const r = cv.getBoundingClientRect(), k = Math.floor((e.clientX - r.left)/(bw + gap)); if (ws[k]){ UI.week = ws[k].start; UI.sel = Object.keys(C.plan.days).sort().find(d => d >= ws[k].start && d <= addDays(ws[k].start, 6)) || ws[k].start; render(); } };
}
function wire(wk){
  $('#cClose').onclick = close;
  $('#cEdit').onclick = () => { UI.editing = true; render(); };
  const go = d => { const i = wk.idx + d, w = C.plan.weeks[i]; if (!w) return; UI.week = w.start; const t = today(); UI.sel = w.start <= t && t <= addDays(w.start, 6) ? t : (Object.keys(C.plan.days).sort().find(k => k >= w.start && k <= addDays(w.start, 6)) || w.start); render(); };
  $('#cPrev').onclick = () => go(-1); $('#cNext').onclick = () => go(1);
  document.querySelectorAll('.cday').forEach(b => b.onclick = () => { UI.sel = b.dataset.k; render(); });
  const k = UI.sel;
  const ride = $('#cRide'); if (ride) ride.onclick = () => rideNow(k);
  const mv = $('#cMoveTo'); if (mv) mv.onchange = () => { if (!mv.value) return; const r = move(k, mv.value); C.chat.push({who:'you', text:`Move ${fmtDay(k, {weekday:'long'})}'s ride to ${fmtDay(mv.value, {weekday:'long'})}`, t:Date.now()}); say(r.msg); if (r.ok){ note(r.msg); UI.sel = mv.value; } save(); render(); };
  const sk = $('#cSkip'); if (sk) sk.onclick = () => { chat('skip ' + fmtDay(k, {day:'numeric', month:'short'})); render(); };
  const rs = $('#cRestore'); if (rs) rs.onclick = () => { const s = C.plan.days[k]; s.status = 'planned'; if (k < today()){ const slot = findFree(today(), addDays(monday(k), 6), []); if (slot){ C.plan.days[slot] = {...s, movedFrom:k}; C.plan.days[k].status = 'skipped'; UI.sel = slot; } else s.status = 'skipped'; } save(); render(); };
  const ae = $('#cAddEasy'); if (ae) ae.onclick = () => { if (C.plan.off) delete C.plan.off[k]; C.plan.days[k] = {type:'endurance', dur:60, key:false, status:'planned'}; save(); render(); };
  $('#cForm').onsubmit = e => { e.preventDefault(); const v = $('#cIn').value.trim(); if (!v) return; chat(v); render(); setTimeout(() => $('#cIn') && $('#cIn').focus(), 0); };
  document.querySelectorAll('.sugg button').forEach(b => b.onclick = () => { chat(b.textContent); render(); });
}
function rideNow(k){
  const def = register(k); if (!def) return;
  settings.workout = def.id; if (settings.sport !== 'ride'){ settings.sport = 'ride'; applySport(); } saveSettings();
  if (typeof renderWorkouts === 'function') renderWorkouts();
  close();
  if (S.phase === 'run' || S.phase === 'countdown'){ toast('Finish or end your current ride first, then start this session.', 5000); return; }
  if (typeof closeSetup === 'function') closeSetup();
  $('#summary').classList.add('hidden');
  startRun();
  toast(`${def.name}: your trainer holds each interval's watts in ERG. Ride any route you like.`, 6000);
}
function setupHTML(){
  const p = C.profile || {hours:4, days:[1, 3, 5], longDay:5, position:'aero', goal:{type:'race', raceType:'70.3', name:'', date:addDays(today(), 7*20)}};
  UI.draft = UI.draft || JSON.parse(JSON.stringify(p)); const d = UI.draft, g = d.goal;
  const gpx = ROUTES.filter(r => r.id.startsWith('gpx:'));
  return `<div class="chead" style="margin-bottom:6px"><h2 class="grow" style="margin:0">${C.plan ? 'Change your goal' : 'Build your training plan'}</h2>${C.plan ? '<button class="btn" id="cCancel">Cancel</button>' : '<button class="btn" id="cClose">✕ Close</button>'}</div>
  <p class="sub" style="margin:0 0 14px">Tell me what you're aiming for and how much time you have. I'll build a plan of rides with power targets for your trainer, then adjust it as you go: when a session feels too hard or easy, when you miss one, or when you tell me your week changed.</p>
  <div class="cform">
    <div class="goalpick"><button type="button" data-g="race" class="${g.type === 'race' ? 'on' : ''}"><b>🏁 A race</b><span>Peak on race day, with race-pace work and a taper</span></button>
      <button type="button" data-g="fitness" class="${g.type === 'fitness' ? 'on' : ''}"><b>📈 Fitness and FTP</b><span>A 16-week plan without a race</span></button></div>
    ${g.type === 'race' ? `
    <label>Race<select id="fType">${Object.entries(RACES).map(([k, r]) => `<option value="${k}" ${g.raceType === k ? 'selected' : ''}>${r.name}</option>`).join('')}</select></label>
    <label>${RACES[g.raceType] && RACES[g.raceType].mtb ? 'First day of the race' : 'Race date'}<input type="date" id="fDate" value="${g.date}" min="${addDays(today(), 14)}">${RACES[g.raceType] && RACES[g.raceType].mtb ? '<span style="font-size:12px">sani2c 2027: Adventure starts 5 May, OG starts 6 May.</span>' : ''}</label>
    <label>Name (optional)<input id="fName" value="${esc(g.name || '')}" placeholder="${RACES[g.raceType] && RACES[g.raceType].mtb ? 'e.g. sani2c' : 'e.g. Ironman 70.3 East London'}"></label>
    ${RACES[g.raceType] && RACES[g.raceType].mtb ? `<label style="grid-column:1/-1">Stages: distance and climbing for each day<input id="fStages" value="${(g.stages && g.stages.length ? g.stages : SANI2C).map(([k, c]) => `${k} km ${c} m`).join(', ')}"><span style="font-size:12px">Filled in with sani2c's three days. Change them for another stage race, one day per comma.</span>
      ${![0, 1, 2, 3, 4, 5].some(i => d.days.includes(i) && d.days.includes(i + 1)) ? '<span style="font-size:12px;color:var(--warn)">Tip: stage races reward riding on back-to-back days. If you can ride two days in a row (Saturday and Sunday, say), add them and I\'ll make the second one a long ride too.</span>' : ''}</label>` : `
    <label>Bike course for the prediction<select id="fRoute"><option value="">A flat course of the race distance</option>${gpx.map(r => `<option value="${esc(r.id)}" ${g.routeId === r.id ? 'selected' : ''}>${esc(r.name)} (${(r.length/1000).toFixed(0)} km)</option>`).join('')}</select></label>
    <label>Riding position on race day<select id="fPos"><option value="aero" ${d.position === 'aero' ? 'selected' : ''}>Aero bars / TT bike</option><option value="drops" ${d.position === 'drops' ? 'selected' : ''}>Road bike, drops</option><option value="hoods" ${d.position === 'hoods' ? 'selected' : ''}>Road bike, hoods</option></select></label>`}` : ''}
    <label>Hours a week on the bike: <b id="fHv" style="color:var(--ink)">${d.hours} h</b><input type="range" id="fHours" min="2" max="15" step="0.5" value="${d.hours}"></label>
    <label>Your FTP (watts)<input type="number" id="fFtp" min="80" max="500" step="5" value="${settings.ftp}"><span style="font-size:12px">Not sure? Leave it: your plan starts with a ramp test that measures it.</span></label>
    <label style="grid-column:1/-1">Days you can ride<div class="dpick" id="fDays">${DOW.map((x, i) => `<button type="button" data-d="${i}" class="${d.days.includes(i) ? 'on' : ''}">${x}</button>`).join('')}</div></label>
    <label>Long ride day<select id="fLong">${d.days.map(i => `<option value="${i}" ${d.longDay === i ? 'selected' : ''}>${DOWL[i]}</option>`).join('')}</select></label>
  </div>
  <p class="sub" id="fErr" style="color:#ff8a96;min-height:18px;margin:10px 0 0"></p>
  <div class="foot" style="margin-top:6px">${C.plan ? '<span class="note" style="margin-right:auto">Your rides so far are kept. The plan is rebuilt from this week.</span>' : ''}<button class="btn primary" id="cBuild">${C.plan ? 'Rebuild my plan' : 'Build my plan'}</button></div>`;
}
function wireSetup(){
  const d = UI.draft;
  const c = $('#cClose'); if (c) c.onclick = close;
  const cc = $('#cCancel'); if (cc) cc.onclick = () => { UI.editing = false; UI.draft = null; render(); };
  const sync = () => { const v = id => { const x = $(id); return x ? x.value : null; };
    if ($('#fStages')){ const st = [...v('#fStages').matchAll(/(\d+(?:\.\d+)?)\s*km\D*?(\d[\d ,]*)\s*m\b/gi)].map(m => [+m[1], +m[2].replace(/[ ,]/g, '')]); d.goal.stages = st; }
    if ($('#fType')){ d.goal.raceType = v('#fType'); d.goal.date = v('#fDate') || d.goal.date; d.goal.name = v('#fName'); d.goal.routeId = v('#fRoute') || null; d.position = v('#fPos'); }
    d.hours = +v('#fHours'); d.ftp = +v('#fFtp'); d.longDay = +v('#fLong'); };
  document.querySelectorAll('.goalpick button').forEach(b => b.onclick = () => { sync(); d.goal.type = b.dataset.g; render(); });
  // picking the stage race fills in sani2c: its three days, its name and the OG start date
  const ft = $('#fType'); if (ft) ft.onchange = () => { const was = d.goal.raceType; sync();
    if (was !== d.goal.raceType && RACES[d.goal.raceType].mtb){ d.goal.stages = SANI2C.map(x => [...x]); if (!d.goal.name || /70\.3|ironman/i.test(d.goal.name)) d.goal.name = 'sani2c'; if (today() < '2027-04-20') d.goal.date = '2027-05-06'; }
    render(); };
  $('#fHours').oninput = e => $('#fHv').textContent = e.target.value + ' h';
  document.querySelectorAll('#fDays button').forEach(b => b.onclick = () => { sync(); const i = +b.dataset.d; d.days = d.days.includes(i) ? d.days.filter(x => x !== i) : [...d.days, i].sort(); if (!d.days.includes(d.longDay)) d.longDay = d.days.includes(5) ? 5 : d.days.includes(6) ? 6 : d.days[d.days.length - 1]; render(); });
  $('#cBuild').onclick = () => {
    sync(); const err = $('#fErr');
    if (d.days.length < 2) return err.textContent = 'Pick at least two days you can ride.';
    if (d.goal.type === 'race' && (!d.goal.date || daysBetween(today(), d.goal.date) < 14)) return err.textContent = 'Pick a race date at least two weeks away.';
    if (d.goal.type === 'race' && daysBetween(today(), d.goal.date) > 280) return err.textContent = 'That race is more than 40 weeks away: pick Fitness and FTP for now, and set the race closer to the time.';
    if (isMtb(d.goal) && (!d.goal.stages || d.goal.stages.length < 2 || d.goal.stages.length > 10 || d.goal.stages.some(([k, c]) => !(k >= 10 && k <= 250) || !(c >= 0 && c <= 6000)))) return err.textContent = 'Write each day as "89 km 1027 m", separated by commas (2 to 10 days).';
    if (d.hours*60/d.days.length < 35) return err.textContent = `${d.hours} hours over ${d.days.length} days is under 35 minutes a ride. Pick fewer days or more hours.`;
    if (d.ftp >= 80 && d.ftp <= 500 && d.ftp !== settings.ftp){ settings.ftp = d.ftp; saveSettings(); const f = $('#sFtp'); if (f) f.value = d.ftp; }
    // keep what's already done this week
    const keep = C.plan ? Object.fromEntries(Object.entries(C.plan.days).filter(([k, s]) => k < today() || s.status === 'done')) : {};
    C.profile = {hours:d.hours, days:d.days, longDay:d.longDay, position:d.position || 'aero', goal:{...d.goal}};
    if (d.goal.type !== 'race') C.profile.goal = {type:'fitness'};
    const off = C.plan && C.plan.off ? C.plan.off : {};
    if (!isMtb(C.profile.goal)) delete C.profile.goal.stages;
    applyNames(); buildPlan(C.profile); Object.assign(C.plan.days, keep); C.plan.off = off; C.adj = 100; C.ease = null;
    UI.editing = false; UI.draft = null; UI.week = monday(today());
    const first = Object.keys(C.plan.days).sort().find(k => k >= today() && C.plan.days[k].status === 'planned'); UI.sel = first || today();
    const n = C.plan.weeks.length, g = C.profile.goal; UI.week = C.plan.weeks[0].start > today() ? C.plan.weeks[0].start : UI.week;
    say(`Your plan is ready: ${n} weeks${g.type === 'race' ? ` to ${g.name || RACES[g.raceType].name} on ${fmtDay(g.date, {day:'numeric', month:'long'})}` : ' to build fitness and FTP'}, about ${d.hours} hours a week on ${d.days.map(i => DOWL[i]).join(', ')}. ${C.plan.weeks[0].start > today() ? `It starts on Monday ${fmtDay(C.plan.weeks[0].start, {day:'numeric', month:'short'})}, so week 1 is a full week. ` : ''}`
      + (first ? `First up: ${describe(first)} ` : '') + 'Tell me whenever your week changes and I\'ll rearrange it.');
    note(`Built a ${n}-week plan.`);
    save(); render();
  };
}

/* ---------------- hooks into the app ---------------- */
const origFinish = finishRun;
finishRun = function(completed){ const was = S.phase; origFinish(completed); if (was === 'run') try { onFinish(completed); } catch (e) { console.error(e); } };
const origRW = renderWorkouts;
renderWorkouts = function(){
  // a plan session you picked earlier (even from another week) must still be there to ride
  if (settings.workout && settings.workout.startsWith('plan:') && C.plan) register(settings.workout.slice(5));
  origRW();
  // plan sessions live in the week strip; the list keeps only the one you've picked
  document.querySelectorAll('#wkList .wkc[data-id^="plan:"]').forEach(x => { if (x.dataset.id !== settings.workout) x.remove(); });
  if (!C.plan) return;
  let wk = monday(today()), chips = [], label = 'This week';
  const fill = () => { chips = []; for (let i = 0; i < 7; i++){ const k = addDays(wk, i), s = C.plan.days[k]; if (!s || s.type === 'race' || s.status === 'skipped') continue; const d = register(k); if (!d) continue;
    chips.push(`<button class="chip${settings.workout === d.id ? ' on' : ''}" data-id="${d.id}"><b>${DOW[i]}${k === today() ? ' · today' : ''}${s.status === 'done' ? ' ✓' : ''}</b><span>${esc(d.name)} · ${fmtDur(s.dur)}</span></button>`); } };
  fill(); if (!chips.length){ wk = addDays(wk, 7); label = 'Next week'; fill(); }
  $('#wkWeek').innerHTML = `<div class="k">${label} in your plan · <a href="#" id="wkCoach" style="color:#c8e64a">open Coach</a></div><div class="chips">${chips.join('') || '<span class="sub">Nothing planned.</span>'}</div>`;
  $('#wkWeek').querySelectorAll('.chip').forEach(b => b.onclick = () => { settings.workout = b.dataset.id; saveSettings(); renderWorkouts(); });
  $('#wkCoach').onclick = e => { e.preventDefault(); open(); };
};
mount();
applyNames();
if (C.plan){ review(); for (let i = 0; i < 7; i++) register(addDays(monday(today()), i)); }
renderWorkouts();
setTimeout(seedLoads, 1500);
window.Coach = {open, chat, predict, state:() => C, buildPlan, review, adapt, onFinish, _t:{addDays, monday, today, dkey, parseDays, fitness, tssFromTrack, genSteps, stepMins}};
})();
