/* ============================================================
 * 네온 드리프트 — 조이콘을 핸들처럼 기울여 밤길을 달리는 자동차 경주 (1~2인 + 컴퓨터 차, 모두 여섯 대)
 *  - 둘이면 화면을 위아래로 나눔. 드리프트하면 니트로가 차고, 니트로를 쓰면 불을 뿜으며 빨라짐
 *  - 컵 둘(네온 컵 · 별빛 컵): 코스 셋을 같은 여섯 대로 이어 달려 점수로 겨룸. 3등 안에 들면 트로피 (코스마다 · 컵마다) · 랜덤 코스: 판마다 다른 코스
 *  - 유령 차: 컴퓨터 차 대신, 우리 집에서 가장 빨랐던 달리기와 나란히 (ghost.js). 아직 기록이 없으면 혼자 달리는 길잡이와
 *  - 이 파일: 경기 흐름(메뉴 → 차 고르기 → 출발 → 결승 → 결과) · 컵과 트로피 · 입력 · 그림 단계 조절 · 소리
 *    달리기 규칙 drive.js · 길 track.js · 그림 scene.js(코스 city · coast · aurora · hanok · lava · orbit) · 불꽃 fx.js · 계기판 hud.js · 로비 neon-ui.js
 *  - 공용 모듈: shared/store.js · audio.js · joycon.js · pads.js · couch.js
 * ============================================================ */
(() => {
'use strict';
const N = window.Nolja, ND = window.ND, JC = N.joycon, PADS = N.pads, COUCH = N.couch, A = N.audio, STORE = N.store;
const DR = ND.drive, TK = ND.track, GH = ND.ghost, SC = ND.scene || null, FX = ND.fx || null, HUD = ND.hud, HEADLESS = !!window.__ND_HEADLESS;   // HEADLESS: 시험용 (그림 없이 규칙과 화면 흐름만)
const $ = id => document.getElementById(id), { clamp, mod } = TK, lerp = (a, b, t) => a + (b - a) * t, smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const { fmt2 } = HUD, CARS = ND.CARS, TRACKS = ND.TRACKS;
const CUPS = [null, { key: 'cup', name: '네온 컵', en: 'NEON CUP', set: [0, 1, 2] }, { key: 'cup2', name: '별빛 컵', en: 'STARLIGHT CUP', set: [3, 4, 5] }];   // key: 기록에 적는 이름 · set: 이어 달리는 코스

// ---------- 설정 ----------
const settings = {
  mode: STORE.get('neon.mode', '2p'),              // '2p' 둘이 함께 · '1p' 혼자
  level: STORE.get('neon.level', 1),               // 컴퓨터 차 실력: 0 쉬움 · 1 보통 · 2 어려움
  ghost: STORE.get('neon.ghost', false),           // 컴퓨터 차 대신 유령 차 한 대와 (컵에서는 안 됨)
  laps: STORE.get('neon.laps', 3),
  course: STORE.get('neon.course', 0),
  cup: STORE.get('neon.cup', 0),                   // 코스 대신 고른 컵: 0 없음 · 1 네온 컵 · 2 별빛 컵 (예전 저장값 true = 네온 컵)
  random: STORE.get('neon.random', false),         // 랜덤 코스: 판마다 다른 코스 (다 돌 때까지 안 겹침)
  cars: STORE.get('neon.cars', [0, 1]),            // P1·P2가 고른 차
  paint: STORE.get('neon.paint', [0, 0]),          // 고른 색 (0 = 그 차의 원래 색)
  autoGas: STORE.get('neon.autoGas', true),        // 자동 가속
  help: STORE.get('neon.help', [false, false]),    // 아이 도움: 저절로 달리고, 굽이에서 알아서 줄이고, 길 안쪽으로 돌려줌
  steerAngle: STORE.get('neon.steerAngle', STORE.get('kart.steerAngle', 28)),   // 조이콘을 이만큼(도) 기울이면 핸들 끝까지
  flip: STORE.get('neon.flip', STORE.get('kart.flip', [false, false])),
  quality: N.prefs().quality,                      // 공용 (다른 게임과 같이 씀)
};
const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, pair = (v, ok, d) => (Array.isArray(v) && v.length === 2 && v.every(ok) ? v : d);
if (!['2p', '1p'].includes(settings.mode)) settings.mode = '2p';
if (!whole(settings.level, 0, 2)) settings.level = 1;
if (![2, 3, 5].includes(settings.laps)) settings.laps = 3;
if (!whole(settings.course, 0, TRACKS.length - 1)) settings.course = 0;
settings.cup = settings.cup === true ? 1 : whole(settings.cup, 1, CUPS.length - 1) ? settings.cup : 0; settings.random = settings.random === true && !settings.cup; settings.ghost = settings.ghost === true && !settings.cup;
settings.cars = pair(settings.cars, v => whole(v, 0, CARS.length - 1), [0, 1]); settings.paint = pair(settings.paint, v => whole(v, 0, 7), [0, 0]);
for (const k of ['help', 'flip']) settings[k] = pair(settings[k], () => true, [false, false]).map(v => !!v);
if (!(settings.steerAngle >= 15 && settings.steerAngle <= 45)) settings.steerAngle = 28;
const saveSettings = () => { for (const k in settings) STORE.set(k === 'quality' ? k : 'neon.' + k, settings[k]); };
const TOUR = N.cup && N.cup.enter('neon', settings, k => 'neon.' + k);   // 놀자컵으로 들어온 판이면 짧은 규칙으로 (평소 설정은 그대로), 아니면 null (shared/cup.js)

// 색: 그 차의 원래 색 + 모든 차가 같이 쓰는 색 일곱
const PALETTE = [['#ff2358', '#19e3ff'], ['#ffd21f', '#ff2e9a'], ['#ff6a13', '#ffe14d'], ['#12c4d6', '#7dffb0'], ['#8a3dff', '#ff2e9a'], ['#35e070', '#fff06a'], ['#f2f4ff', '#3a8bff'], ['#15161f', '#ff2e9a']];
function paintOf(model, k) { const own = CARS[model], rest = PALETTE.filter(p => p[0] !== own.color); const p = k ? rest[(k - 1) % rest.length] : [own.color, own.neon]; return { color: p[0], neon: p[1] }; }

// ---------- 경기 상태 ----------
const game = {
  state: 'race',       // countdown · race · finish(사람이 다 들어옴) · result · select
  demo: true,          // 메뉴 뒤에서 도는 시범 경기
  paused: false, t: 0, stateT: 0, goT: 0, cd: 0, laps: 3, resultAt: 0, cutoffAt: 0, shake: [0, 0], order: [],
};
let clock = 0, sight = 0;          // clock 경기 시간(멈추면 같이 멈춤) · sight 그림이 흐르는 시간
let cars = [], ghost = null, tr = null, course = -1, demoHeld = false, pausedAt = 0, pauseHold = 1;
const T = () => clock;
let realNow = () => performance.now() / 1000;
const human = p => cars.find(c => c.human === p) || null, racingNow = () => !game.demo && ['countdown', 'race', 'finish'].includes(game.state), two = () => settings.mode === '2p';
const setDemoPaused = on => { demoHeld = !!on && game.demo && !game.paused; return demoHeld; };

// 컴퓨터 차 실력: 굽이에서 내는 빠르기 · 저마다 다른 폭 · 앞서면 기다려 주는 만큼(거리, 많아야) · 뒤처지면 따라오는 만큼 · 사람보다 몇 m 앞까지는 안 기다리나(차마다)
// 보통은 드리프트를 안 써도 3등쯤, 잘 쓰면 1등. 어려움은 굽이를 안쪽으로 타는 고수가 셋에 한 번쯤 1등이 되게 맞춤 (tools/test_neon.js의 사람 흉내로 잼)
const LEVELS = [{ skill: 0.70, mix: 0.05, wait: [110, 0.16], chase: 0.02, hold: [70, 42, 18, -8, -30, -50] }, { skill: 0.765, mix: 0.045, wait: [70, 0.16], chase: 0.04, hold: [45, 18, -6, -26, -42, -58] }, { skill: 0.885, mix: 0.03, wait: [250, 0.10], chase: 0.05, hold: [60, 34, 10, -12, -32, -52] }];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function switchCourse(i) {   // 바뀌었으면 true. 길을 새로 세우는 데 0.2~0.5초 (느린 TV는 몇 초)
  if (course === i && tr) return false; course = i;
  if (SC && !HEADLESS) tr = SC.load(i); else tr = TK.make(i);
  DR.profile(tr); return true;
}
// 여섯 대를 줄 세움. 사람은 맨 뒷줄에 나란히 (앞차를 따라잡는 재미), 컴퓨터 차는 안 고른 차부터
function setupRace(demo) {
  const hum = demo ? [] : two() ? [0, 1] : [0], picked = hum.map(p => settings.cars[p]), pool = shuffle(CARS.map((c, i) => i).filter(i => !picked.includes(i))), L = LEVELS[demo ? 1 : settings.level], cast = !demo && cup.on && cup.cast; cars = []; ghost = null;   // cast: 컵은 끝까지 같은 여섯 대
  const add = (model, who, look) => { const c = DR.makeCar(cars.length, model, who); Object.assign(c, { color: look.color, neon: look.neon, name: CARS[model].name, lapN: -1, lapAt: 0, best: 0, gasAt: 0, hold: 0, auto: false }); cars.push(c); return c; };
  hum.forEach((p, k) => { let look = paintOf(picked[k], settings.paint[p]); if (k && cars[0].color === look.color) look = paintOf(picked[k], (settings.paint[p] + 1) % 8 || 1); if (k && cars[0].color === look.color) look = paintOf(picked[k], 6); const c = add(picked[k], p, look); c.help = c.helped = settings.help[p]; c.rec = GH.recorder(); });
  if (!demo && settings.ghost && !cup.on) summon(add, pool); else
  while (cast && cars.length < 6) add(cast[cars.length].model, -1, cast[cars.length]);
  while (!ghost && cars.length < 6) { const m = pool.length ? pool.shift() : Math.floor(Math.random() * CARS.length), used = cars.map(c => c.color); let look = paintOf(m, 0); for (let q = 1; q < 8 && used.includes(look.color); q++) look = paintOf(m, q); add(m, -1, look); }
  if (cup.on && !demo) cup.cast = cars.map(c => ({ model: c.model, color: c.color, neon: c.neon }));
  // 자리: 두 줄로 어긋나게. 컴퓨터 차가 앞, 사람이 뒤
  const line = [...cars.filter(c => c.human < 0), ...cars.filter(c => c.human >= 0)];
  line.forEach((c, k) => { const row = Math.floor(k / 2), solo = c.human >= 0 && hum.length === 1; c.s = -9 - row * 10 - (k % 2 && !(c.human >= 0) ? 4 : 0); c.d = c.human >= 0 ? (hum.length === 2 ? (c.human ? 3 : -3) : 3) : (k % 2 ? 3 : -3); if (solo) c.s = -9 - 2 * 10 - 4; });
  if (ghost) for (const c of cars) { c.s = two() ? -29 : -33; c.d = c.human < 0 ? (two() ? 0 : -3) : two() && !c.human ? -3 : 3; }   // 여느 경주와 같은 자리에서 떠나야 기록을 견줄 수 있음
  const hold = cup.on && !demo ? shuffle(L.hold.slice()) : L.hold; let k = 0;   // 컵은 같은 차가 늘 앞서지 않게 경주마다 섞음
  for (const c of cars) if (c.human < 0) { c.skill = L.skill * (settings.level === 2 && tr.def.hard || 1) * (1 + (Math.random() - 0.5) * 2 * L.mix); c.lineK = 0.8 + Math.random() * 0.35; c.hold = hold[k++]; }
  if (demo) { const at = Math.random() * tr.len; cars.forEach((c, i) => { c.s = at - i * 11 + 40; c.d = TK.sample(tr, tr.line, c.s); c.v = 52; c.lapN = Math.floor(c.s / tr.len); c.skill = 0.86 + i * 0.012; c.nitro = 1.5; }); }
  tr.t0 = 0; for (const w of tr.wisps) w.at.fill(-99); for (const c of cars) if (c.human < 0 && !demo) Object.assign(c, { care: [0.55, 0.8, 1][settings.level], flair: [0.25, 0.5, 0.8][settings.level] });   // 불기둥은 출발부터 늘 같은 차례로 · 쉬움에서는 컴퓨터 차도 가끔 걸리고 묘기도 덜 부림
  if (ghost && ghost.tape) ghostAt(0);
  DR.ranks(cars); game.lapWas = demo ? 0 : recOf(course).lap || 0; game.order = []; game.shake = [0, 0]; game.cutoffAt = 0; game.laps = settings.laps;
  if (SC && !HEADLESS) { SC.setCars(cars.map(c => ({ model: c.model, paint: c.color, neon: c.neon, ghost: c === ghost }))); if (FX) FX.clear(); for (const cs of view.cams) cs.snap = true; }
}

// ---------- 유령 차: 가장 빨랐던 달리기를 그대로 되살림 (없으면 고른 실력의 컴퓨터가 혼자 달리는 길잡이). 아무와도 안 부딪히고 바람도 안 줌 ----------
// 누구와: 최고 기록. 그보다 4% 넘게 느렸으면 '한 판 더!'를 이어 가는 동안은 방금 달린 나(near)와 겨루다가, 가까워지면 다시 최고 기록과 (메뉴로 나가면 잊음)
let near = null; const NEAR = 1.04;
function rivalTape() {
  const id = TRACKS[course].id, T = GH.load(id, settings.laps, tr.len), L = near && near.key === GH.keyOf(id, settings.laps) ? near.tape : null; return L && (!T || L.t > T.t * NEAR) ? { T: L, kind: 'near', by: near.by } : { T, kind: T ? 'best' : 'pace', by: '' };
}
function summon(add, pool) {
  const { T, kind, by } = rivalTape(), hue = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d), m = T && whole(T.car, 0, CARS.length - 1) ? T.car : pool[0], own = paintOf(m, 0);
  ghost = add(m, -1, T ? { color: hue(T.color, own.color), neon: hue(T.neon, own.neon) } : own); ghost.ghost = true; ghost.tape = T; ghost.kind = kind; ghost.by = by; ghost.who = T ? N.who.tidy(T.who) : ''; ghost.rec = GH.recorder(); if (T) ghost.ai = false;
  // 내 자리에서 떠난 기록이면 겹쳐 보이니까 옆 차선에서 나와 3초쯤에 제 길로 (보이는 것만)
  ghost.aside = 0; if (T) { const near = d => Math.abs(T.d[0] - d) < 2.4; ghost.aside = two() ? (near(-3) ? 3 : near(3) ? -3 : 0) : near(3) ? -6 : 0; }
}
function ghostAt(t) { const g = ghost; GH.put(g.tape, g, t); g.d += g.aside * (1 - smooth((t - 0.6) / 3)); }
function haunt(h, think) {
  const g = ghost, t = clock - game.goT; if (g.tape) { ghostAt(t); return; } if (think) DR.pilot(g, tr, [g], clock); DR.step([g], tr, h, clock, null); g.rec.push(g, t);
}
const ghostTag = () => (ghost.kind === 'pace' ? '길잡이' : ghost.kind === 'near' ? `아까 ${ghost.by || '나'}` : ghost.who || '유령'), ghostName = () => (ghost.kind === 'pace' ? '길잡이 유령' : ghost.kind === 'near' ? (ghost.by ? `아까 ${ghost.by}` : '아까') : ghost.who ? `${ghost.who}의 유령` : '유령');   // 차 위의 이름표 · 글 속의 이름 (○○보다 0.42초 빨라요)
const versusGhost = (gap, n = 2) => `${ghostName()}보다 ${Math.abs(gap).toFixed(n)}초 ${gap <= 0 ? '빨라요' : '늦어요'}`;
function gapOf(c) {   // 유령보다 몇 초 늦나 (-면 앞섬): 앞선 쪽이 이 자리를 언제 지났는지로
  const g = ghost, now = c.done ? c.finishT : clock - game.goT; if (c.done && (g.done || g.tape)) return c.finishT - (g.tape ? g.tape.t : g.finishT); if (g.tape) return now - GH.when(g.tape, c.s);
  return c.s <= g.s ? now - GH.when(g.rec, c.s) : GH.when(c.rec, g.s) - (clock - game.goT);
}
const tapeOf = (c, at) => GH.pack(c.rec, { t: at, laps: c.laps.slice(), len: tr.len, car: c.model, color: c.color, neon: c.neon, who: N.who.named(c.human) ? N.who(c.human) : '' });
function keepTape(c, at) {   // 가장 빠르면 다음부터는 이 달리기가 유령 (컴퓨터 차와 달린 판도). 아이 도움을 켠 판은 빼고
  if (!c.rec || !canRecord(c)) return; const id = TRACKS[course].id, old = GH.load(id, game.laps, tr.len); if (old && old.t <= at) return;
  GH.save(id, game.laps, tapeOf(c, at)); c.newTape = true;
}
function nextGhost(c) {   // 결과 화면에서: 다음 판의 유령을 정하고, 바뀌면 그 말을
  if (!c.done) return ''; const cur = rivalTape(), t = c.finishT; if (!cur.T || t > cur.T.t * NEAR || (cur.kind === 'near' && t < cur.T.t)) near = { key: GH.keyOf(TRACKS[course].id, settings.laps), by: two() ? N.who(c.human) : '', tape: GH.open(tapeOf(c, t)) };
  const to = rivalTape(), who = to.T ? N.who.tidy(to.T.who) : ''; return to.kind === 'near' && to.T.t === near.tape.t && near.tape.t === t ? '다음 판은 방금 이 달리기와 겨뤄요' : to.kind === 'best' && ghost.kind === 'near' && !c.newTape ? `잘했어요! 다음 판은 ${who ? `${who}의 ` : ''}유령 ${fmt2(to.T.t)}에 도전` : '';
}

// ---------- 한 걸음 ----------
const ev = [];
function advance(dt) {
  const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n, real = ghost ? cars.filter(c => c !== ghost) : cars; ev.length = 0;
  for (let k = 0; k < n; k++) {
    clock += h; if (k % 2 === 0) for (const c of real) if (c.ai || c.done || c.auto) DR.pilot(c, tr, real, clock);
    DR.step(real, tr, h, clock, ev); if (ghost) haunt(h, k % 2 === 0); if (!game.demo) { for (const c of real) if (c.rec && !c.done) c.rec.push(c, clock - game.goT); laps(); }
  }
  if (!game.demo) trapSound(dt);
  DR.ranks(cars); for (const e of ev) react(e, cars[e.i]);
}
const stick = (id, c) => { if (!game.demo && N.stickers) N.stickers.give(id, two() && c ? c.human : -1); }, stickLook = c => { if (N.stickers) N.stickers.look(true, two() ? c.human : -1); };   // 스티커북 (shared/stickers.js): 처음 해낸 것만 한 번 알림. look은 트로피로 받는 것 (트로피를 적은 바로 뒤에)
function laps() {   // 출발선을 지난 때를 칸 사이까지 정확히 (장면 수가 달라도 기록이 같게)
  for (const c of cars) {
    const lap = Math.floor(c.s / tr.len); if (lap <= c.lapN) continue; const first = c.lapN < 0; c.lapN = lap; if (first && lap === 0 || c.done) continue;
    const at = clock - game.goT - (c.s - lap * tr.len) / Math.max(5, c.v * Math.cos(c.dir)), t = at - c.lapAt; c.lapAt = at; c.laps.push(t); c.best = Math.min(...c.laps); const rec = canRecord(c) && record('lap', t); if (rec) { c.newLap = true; if (game.lapWas) stick('n-record', c); }   // 결승선에 들어오는 마지막 바퀴까지
    if (lap >= game.laps) finishCar(c, at); else if (c.human >= 0 && game.state === 'race') lapUp(c, t, lap, rec);
  }
}
function lapUp(c, t, lap, rec) {
  const final = lap === game.laps - 1;
  HUD.msg(c.human, final ? '마지막 바퀴!' : `${lap + 1}번째 바퀴`, final ? '#ffd84d' : '#ffffff', ghost ? versusGhost(gapOf(c)) : `${rec ? '새 기록! ' : ''}한 바퀴 ${fmt2(t)}`, 2.2, clock);
  if (final && !snd.final) { snd.final = true; sfx('finalLap'); snd.tempo = 1.08; A.tempo(1.08); } else sfx('spark', 2);
}
function finishCar(c, at) {
  if (c.out) return; if (c.tape) at = c.tape.t; if (c === ghost) c.goneAt = clock; c.done = true; c.finishT = at; game.order.push(c.i); c.place = game.order.length; if (game.demo) return;
  if (c.human >= 0) {
    keepTape(c, at); if (canRecord(c) && record('race', at)) c.newRace = true; c.trophy = ghost ? null : newTrophy(TRACKS[course].id, c.place); stickLook(c); if (two() && cars.every(o => o.human < 0 || o.done && !o.auto)) stick('n-duel'); HUD.place(c.human, c.place, at, !!c.newRace, ghost && versusGhost(gapOf(c))); sfx('jingle', c.place === 1); sfx(c.place <= 3 ? 'cheer' : 'applause', c.place === 1 ? 2.4 : c.place <= 3 ? 1.4 : 0.4); rumble(c.human, 0.6, 240); if (FX && !HEADLESS && c.place <= 3) FX.party(c.i); c.shotT = clock;
  }
  if (game.state !== 'race') return;
  if (cars.every(o => o.human < 0 || o.done)) { game.state = 'finish'; game.resultAt = clock + 4; snd.hold = clock + 7; game.cutoffAt = 0; return; }
  const limit = c.human >= 0 ? 45 : cars.every(o => o.human >= 0 || o.done) ? 60 : 0; if (limit) game.cutoffAt = Math.min(game.cutoffAt || Infinity, clock + Math.max(limit, waitFor()));
}
// 남은 사람이 지금까지 달려온 빠르기로 들어올 때까지 걸릴 시간 (넉넉하게. 2분 반을 넘으면 0)
function waitFor() { const run = clock - game.goT, late = cars.filter(o => o.human >= 0 && !o.done).map(o => (tr.len * game.laps - o.s) / Math.max(0.1, o.s / run) * 1.2 + 10).filter(s => s <= 150); return Math.max(0, ...late); }
function cutoff() { game.cutoffAt = 0; for (const c of cars) if (c.human >= 0 && !c.done) { c.auto = true; c.out = true; HUD.place(c.human, 0); } game.state = 'finish'; game.resultAt = clock + 2.5; }
// 기록 (이 브라우저에): 코스마다 가장 빠른 바퀴 · 바퀴 수마다 가장 빠른 완주. 아이 도움을 켠 사람과 시간이 끝나 저절로 달리는 차는 빼고
let REC = STORE.get('neon.records', {}); if (!REC || typeof REC !== 'object' || Array.isArray(REC)) REC = {};
const canRecord = c => c.human >= 0 && !c.helped && !c.auto && !game.demo, recOf = i => { const r = REC[TRACKS[i].id]; return r && typeof r === 'object' ? r : {}; };
function record(kind, t) { const id = TRACKS[course].id, r = REC[id] = Object.assign({}, recOf(course)); if (kind === 'lap') { if (r.lap && r.lap <= t) return false; r.lap = t; } else { const m = r.race = Object.assign({}, r.race); if (m[game.laps] && m[game.laps] <= t) return false; m[game.laps] = t; } STORE.set('neon.records', REC); return true; }
// 트로피: 코스는 들어온 등수, 컵은 종합 순위로 1·2·3등 = 금·은·동 (컴퓨터 실력도 아이 도움도 안 가림). 어려움에서 1등이면 왕관. 더 좋아질 때만 바뀜 — REC.trophy의 { 코스 id · 'cup' · 'cup2': { p 등수, lv 컴퓨터 실력 } }
const TROPHY = ['', '금', '은', '동'], crowned = t => !!t && t.p === 1 && t.lv === 2, trophyOf = key => { const t = (REC.trophy || {})[key]; return t && whole(t.p, 1, 3) ? { p: t.p, lv: whole(t.lv, 0, 2) ? t.lv : 0 } : null; };
function newTrophy(key, p) {   // 처음 받거나 색이 오르거나 왕관을 쓰면 { p, crown, was: 전에 받은 것 }
  const old = trophyOf(key), lv = settings.level; if (!whole(p, 1, 3) || old && (old.p < p || old.p === p && old.lv >= lv)) return null; if (!REC.trophy || typeof REC.trophy !== 'object' || Array.isArray(REC.trophy)) REC.trophy = {};
  REC.trophy[key] = { p, lv }; STORE.set('neon.records', REC); const crown = crowned({ p, lv }); return !old || p < old.p || crown ? { p, crown, was: old ? old.p : 0 } : null;
}

// ---------- 컵: 코스 셋을 차례로 달리고 등수 점수를 더해 종합 순위 ----------
const POINTS = [10, 8, 6, 4, 2, 1], cup = { on: false, no: 1, race: 0, cast: null, pts: [], places: [], scored: -1, aided: [false, false] };   // pts·places는 차 번호마다 · aided 아이 도움을 쓴 사람 (최고 점수에는 안 셈)
const cupSet = () => CUPS[cup.no].set, cupBest = no => { const n = no && REC[CUPS[no].key]; return whole(n, 1, 30) ? n : 0; }, cupLast = () => cup.on && cup.race >= cupSet().length - 1, cupMid = () => cup.on && !cupLast();   // 마지막 코스 · 아직 코스가 남음
function startCup(no) { Object.assign(cup, { on: true, no: no || settings.cup || 1, race: 0, cast: null, pts: Array(6).fill(0), places: Array.from({ length: 6 }, () => []), scored: -1, aided: [false, false] }); startRace(); }
function cupScore(order) { if (!cup.on || cup.scored === cup.race) return; cup.scored = cup.race; order.forEach((c, k) => { cup.pts[c.i] += POINTS[k]; cup.places[c.i][cup.race] = k + 1; if (c.human >= 0 && c.helped) cup.aided[c.human] = true; }); }
const standings = () => cars.slice().sort((a, b) => cup.pts[b.i] - cup.pts[a.i] || cup.places[a.i][cup.race] - cup.places[b.i][cup.race]);   // 점수가 같으면 방금 경주에서 앞선 쪽이 위

function rubber(dt) {
  const hum = cars.filter(c => c.human >= 0 && !c.done), L = LEVELS[settings.level]; if (!hum.length) return; const best = Math.max(...hum.map(c => c.s)), worst = Math.min(...hum.map(c => c.s));
  for (const c of cars) {
    if (c === ghost) continue; let want = 1; if (c.human >= 0) { if (two() && cars.some(o => o.human >= 0 && o !== c)) { const o = human(1 - c.human), gap = (o ? o.s : c.s) - c.s; want = 1 + clamp((gap - 50) / 1200, 0, 0.05); } }   // 둘이 할 때 많이 뒤처지면 조금 더 빨라짐
    else { const lead = c.s - best - c.hold; if (lead > 0) want = 1 - Math.min(L.wait[1], lead / L.wait[0] * L.wait[1]); else if (c.s < worst - 60) want = 1 + Math.min(L.chase, (worst - 60 - c.s) / 900); }
    c.band += (want - c.band) * Math.min(1, dt * 1.5);
  }
}

// 앞에서 솟는 불기둥과 떨어지는 별똥별: 사람 차에 가까울수록 크게
function trapSound(dt) {
  const loud = {};
  for (const z of tr.traps) {
    const h = DR.heat(tr, z, clock), star = z.k === 'star', fall = star && h + 0.62 >= 0 && h + 0.62 < dt; if (!fall && !(h >= 0 && h < dt)) continue; const name = fall ? 'starFall' : star ? 'starHit' : 'gush';
    for (const c of cars) if (c.human >= 0 && !c.done) { const ds = TK.mod(z.s - c.s + 40, tr.len) - 40; if (ds < 140) loud[name] = Math.max(loud[name] || 0, 1 - Math.abs(ds - 15) / 125); }
  }
  for (const name in loud) if (loud[name] > 0.1) sfx(name, loud[name] * loud[name]);
}

// ---------- 일어난 일 → 소리 · 떨림 · 글씨 ----------
function react(e, c) {
  if (FX && !HEADLESS) FX.event(e, c); const p = c.human; if (game.demo || p < 0 || c.done) return; const shake = v => { game.shake[p] = Math.max(game.shake[p], v); };
  if (e.k === 'nitro') { if (c.nitro > DR.K.NMAX - 1.05) stick('n-nitro', c); known[p]++; sfx('nitro'); rumble(p, 0.55, 220); shake(0.5); }
  else if (e.k === 'mini') { if (e.p > 1) stick('n-drift', c); sfx('boost'); rumble(p, 0.35, 120); HUD.msg(p, e.p > 1 ? '슈퍼 드리프트!' : '드리프트 부스트!', e.p > 1 ? '#ffb13b' : '#6fc8ff', '', 1, clock, true); }
  else if (e.k === 'pad') { sfx('boost'); rumble(p, 0.35, 120); }
  else if (e.k === 'wall') { sfx('bump', clamp(e.p / 14, 0.15, 1)); rumble(p, clamp(e.p / 14, 0.2, 0.85), 110); shake(clamp(e.p / 11, 0.15, 0.9)); }
  else if (e.k === 'scrape') { if (clock - (c.scrapeAt || -9) > 0.16) { c.scrapeAt = clock; rumble(p, 0.18, 60); } c.scrapeT = clock; }
  else if (e.k === 'bump') { sfx('bump', clamp(0.25 + e.p / 12, 0.2, 0.9)); rumble(p, clamp(0.3 + e.p / 14, 0.3, 0.8), 90); shake(clamp(0.2 + e.p / 14, 0.2, 0.7)); }
  else if (e.k === 'jump') sfx('whoosh', 0.9);
  else if (e.k === 'trick') { sfx('trick'); rumble(p, 0.3, 90); }
  else if (e.k === 'stunt') { stick('n-trick', c); stunts[p]++; sfx('boost'); rumble(p, 0.5, 170); HUD.msg(p, STUNT[e.p === -3 ? 4 : Math.abs(e.p)], '#ffd84d', '니트로 +', 1.2, clock, true); }
  else if (e.k === 'land') { sfx('land'); rumble(p, 0.45, 100); shake(0.45); }
  else if (e.k === 'draft') { sfx('whoosh', 0.8); if ((c.drafts = (c.drafts || 0) + 1) <= 3) HUD.msg(p, '앞차 바람 타기!', '#bfe7ff', '니트로가 차요', 1.2, clock, true); }   // 글씨는 한 판에 세 번만
  else if (e.k === 'burn') { const star = e.o === 'star'; sfx(star ? 'crash' : 'fire'); rumble(p, 0.75, 200); shake(0.85); HUD.msg(p, star ? '쿵! 별똥별!' : '앗 뜨거!', star ? '#8fd8ff' : '#ff9a4a', (c.burns = (c.burns || 0) + 1) <= 2 ? '빛기둥이 서면 비켜요' : '', 1.5, clock, true); }
  else if (e.k === 'wisp') { sfx('chime', e.p); rumble(p, 0.14, 40); if (e.p === 5) stick('n-wisp', c); if (e.p === 5) HUD.msg(p, '도깨비불 다섯!', '#9ff0ff', '니트로 +', 1.1, clock, true); }
  else if (e.k === 'near') { sfx('spark', 1); HUD.msg(p, '아슬아슬!', '#ffe9a8', '니트로 +', 0.9, clock, true); }
}
const STUNT = ['', '팽이 돌기!', '옆으로 빙글!', '뒤로 공중제비!', '앞으로 공중제비!'];
const rumble = (p, amp, ms) => { if (!game.demo && (p === 0 || p === 1)) { JC.rumble(p, amp, ms); PADS.rumble(p, amp, ms); } };

// ---------- 소리 ----------
const sfxInit = () => A.init(), sfx = (name, ...a) => { if (A[name]) A[name](...a); }, snd = { music: undefined, hold: 0, tempo: 1, final: false, gear: [1, 1] };
const VOL = [['volMusic', 'music'], ['volSfx', 'sfx'], ['volCrowd', 'crowd']];
// 기어: 빠르기마다 여섯 칸. 엔진 소리는 칸마다 낮게 시작해 높아짐
const GEARS = [0, 13, 25, 38, 52, 67, 96];
function revOf(c, p) { let g = snd.gear[p]; while (g < 6 && c.v > GEARS[g] - 0.4) g++; while (g > 1 && c.v < GEARS[g - 1] - 2.5) g--; const up = g !== snd.gear[p]; snd.gear[p] = g; const lo = g === 1 ? 0 : GEARS[g - 1] * 0.62; return { gear: g, shift: up, rpm: clamp((c.v - lo) / (GEARS[g] - lo), 0.05, 1.12) }; }
function syncSound() {
  if (!A.ctx) return; let m = null; if (A.nature) A.nature(racingNow() && !game.paused ? TRACKS[course].amb : null);   // 도시 · 파도 · 바람 소리
  if (menuOpen() || selectOpen() || (resultOpen() && clock > snd.hold)) m = 'garage'; else if (racingNow() && !game.paused) m = TRACKS[course].song || 'race';
  if (m !== snd.music) { snd.music = m; if (m) { A.music(true, m); A.tempo(m !== 'garage' ? snd.tempo : 1); } else A.music(false); }
  for (const p of [0, 1]) {
    const c = human(p), id = 'n' + p, on = c && racingNow() && !game.paused; if (!A.motor) continue; if (!on) { A.motor(id, null); continue; }
    if (game.state === 'countdown') { A.motor(id, { rpm: c.ctl.gasBtn ? 0.62 + 0.2 * Math.sin(sight * 11) : 0.12, load: c.ctl.gasBtn ? 0.8 : 0.1, boost: 0, slide: 0, wind: 0 }); continue; }
    const r = revOf(c, p); A.motor(id, { rpm: r.rpm, load: c.ctl.brake ? 0.05 : c.ctl.gas || c.boostT > 0 || c.help ? 1 : 0.25, boost: c.boost, slide: c.drift && !c.air ? 0.45 + Math.min(0.55, Math.abs(c.slip)) : c.ctl.brake && c.v > 25 ? 0.25 : 0, wind: clamp(c.v / 90, 0, 1), shift: r.shift, scrape: clock - (c.scrapeT || -9) < 0.12 ? 1 : 0 });
  }
}
const motorsOff = () => { if (A.motor) for (const p of [0, 1]) A.motor('n' + p, null); };

// ---------- 매 장면 ----------
// 벽에 닿아 있는 시간이 쌓이면(잘 달리는 동안은 조금씩 줄어듦) '아이 도움'이 있다고 한 번 알려 줌. 막 꺾는 아이는 30~45초째, 처음인 사람은 다섯 바퀴를 달려도 안 뜸
function watchLost(dt) {
  if (game.told) return;
  for (const p of [0, 1]) {
    const c = human(p); if (!c || c.done || c.auto || c.help) continue; const hit = clock - c.wallT < 0.6 || clock - (c.scrapeT || -9) < 0.2;
    if ((c.lostT = Math.max(0, (c.lostT || 0) + (hit ? dt : -dt * 0.1))) < 8) continue;
    game.told = true; const say = COUCH ? COUCH.toast : HUD.toast; say(two() ? `${N.who(p, '이', '가')} 어려워하면 잠깐 멈추고 ‘아이 도움’을 켜 주세요` : '어려우면 잠깐 멈추고 ‘아이 도움’을 켜 보세요', 7000); return;
  }
}
function update(dt) {
  dt = clamp(dt, 0, 0.1); readInputs(dt); pollJoyHelp(); syncSound();
  if (game.paused || demoHeld || ['select', 'result'].includes(game.state)) dropTaps();
  if (game.paused || demoHeld) return; sight += dt;
  if (game.state === 'select') { clock += dt; if (selStartAt && clock >= selStartAt) { if (settings.cup) startCup(settings.cup); else startRace(); } return; }
  if (game.state === 'result') { clock += dt; return; }   // 차는 출발선 앞에 서 있음 (lineUp)
  if (game.state === 'countdown') { clock += dt; countdown(); for (const c of cars) if (c.human >= 0) c.steer += clamp(c.ctl.steer - c.steer, -dt * 10, dt * 10); dropTaps(); return; }
  advance(dt); dropTaps();
  if (!game.demo && game.state === 'race') { rubber(dt); watchLost(dt); if (game.cutoffAt && clock >= game.cutoffAt) cutoff(); }
  if (game.state === 'finish' && clock >= game.resultAt) showResult();
  for (const p of [0, 1]) game.shake[p] = Math.max(0, game.shake[p] - dt * 2.4);
}
function countdown() {
  const left = game.goT - clock, n = Math.ceil(left);
  for (const c of cars) if (c.human >= 0) { if (c.ctl.gasBtn) { if (!c.gasAt) c.gasAt = clock; } else c.gasAt = 0; }
  if (n !== game.cd && n <= 3 && n >= 1) { game.cd = n; keysT = 0; sfx('countdown', n); HUD.big(String(n), 'n' + n); }
  if (left > 0) return; game.state = 'race'; game.stateT = clock; game.cd = 0; sfx('countdown', 0); HUD.big('출발!', 'go'); game.bigOff = clock + 1;
  for (const c of cars) {   // 로켓 스타트: '1'이 떠 있는 동안 가속을 밟기 시작해서 그대로 (살짝 먼저 밟아도 됨. 출발 직전 0.12초는 늦은 것)
    if (c.human >= 0 && c.gasAt && clock - c.gasAt >= 0.12 && clock - c.gasAt <= 1.2) { launched[c.human]++; c.boostT = 1.1; c.boostP = 1; HUD.msg(c.human, '로켓 스타트!', '#ffd84d', '', 1.4, clock); sfx('nitro'); if (FX && !HEADLESS) FX.event({ k: 'nitro', i: c.i, p: 1 }, c); }
    else if (c.human < 0 && Math.random() < 0.2 * settings.level) { c.boostT = 0.7; c.boostP = 0.8; }
  }
}

// ============================================================
// 입력 — 키보드 · 게임패드 · 조이콘(가로로 쥐고 핸들처럼 기울이기)
// ============================================================
const keys = new Set(), taps = new Set(), dropTaps = () => { taps.clear(); for (const jc of JC.list) jc.tap = 0; };   // taps: 두 장면 사이에 눌렀다 뗀 것도 한 번은 누른 것으로
const KB = [
  { left: ['KeyA'], right: ['KeyD'], gas: ['KeyW'], brake: ['KeyS'], drift: ['Space', 'ShiftLeft'], nitro: ['ControlLeft', 'KeyE'] },
  { left: ['ArrowLeft', 'KeyJ'], right: ['ArrowRight', 'KeyL'], gas: ['ArrowUp', 'KeyI'], brake: ['ArrowDown', 'KeyK'], drift: ['ShiftRight', 'Slash', 'KeyU'], nitro: ['ControlRight', 'Period', 'KeyO'] },
];
const GAME_KEYS = new Set(KB.flatMap(m => Object.values(m).flat())), KEYOF = {}; KB.forEach((m, i) => Object.values(m).flat().forEach(c => { KEYOF[c] = i; }));
// 가로로 쥔 조이콘(스틱이 왼쪽): 오른쪽 = 가속 · 아래 = 브레이크 · 위 = 드리프트 · 왼쪽 = 니트로 · 레일의 SR = 드리프트 · SL = 니트로 (카트와 같은 자리)
const B = JC.BTN, JMAP = { R: { gas: B.X, brake: B.A, drift: B.Y | B.SR, nitro: B.B | B.SL }, L: { gas: B.DOWN, brake: B.LEFT, drift: B.RIGHT | B.SR, nitro: B.UP | B.SL } };
const tilt = [0, 1].map(() => ({ v: 0, upright: false, angle: 0, joy: false })), wheel = [0, 0];   // wheel: 화면 속 핸들 각도(도). 조이콘이면 손목 각도 그대로
const turning = (p, dir) => { const c = game.state === 'race' && human(p); return !!c && TK.sample(tr, tr.k, c.s) * dir > 0.003; };   // 길이 그쪽(-1 왼쪽 · +1 오른쪽)으로 굽은 자리인가
function joySteer(p, jc) {   // 조이콘 기울기 → 핸들 -1 ~ 1 (카트와 같은 느낌)
  const st = tilt[p], ax = JC.lean(jc);
  if (jc.stick && jc.stick.y > 200 && jc.stick.y < 3900) { const y = (jc.stick.y - 2048) / 1300 * (jc.kind === 'L' ? -1 : 1); if (Math.abs(y) > 0.5) { st.angle = clamp(y, -1, 1) * 60; return clamp(y, -1, 1); } }
  if (ax === null) return st.v;
  let ang = Math.asin(ax) * 180 / Math.PI * (jc.kind === 'L' ? 1 : -1); if (settings.flip[p]) ang = -ang;
  // 꺾을 까닭이 없는 데서 60° 넘게 1.5초: 세로로 든 것 (긴 굽이에서 힘껏 꺾는 동안은 안 셈)
  const t = realNow(); jc.over = Math.abs(ax) <= 0.86 ? 0 : !jc.over ? 1e-6 : turning(p, Math.sign(ang)) ? jc.over : jc.over + t - jc.overAt; jc.overAt = t;
  st.upright = jc.over > 1.5; if (st.upright) return 0; st.angle = ang;
  return Math.sign(ang) * clamp((Math.abs(ang) - 3) / (settings.steerAngle - 3), 0, 1);
}
const padPrev = {}, padSel = {}, tiltSel = [{ dir: 0, at: 0 }, { dir: 0, at: 0 }];
function readInputs(dt) {
  const out = [0, 1].map(() => ({ steer: 0, gas: false, brake: false, drift: false, nitro: false, tumble: 0, joySteer: null })), any = l => l.some(c => keys.has(c) || taps.has(c));
  for (const p of [0, 1]) for (const m of two() ? [KB[p]] : p ? [] : KB) { if (any(m.left)) out[p].steer -= 1; if (any(m.right)) out[p].steer += 1; for (const k of ['gas', 'brake', 'drift', 'nitro']) out[p][k] = out[p][k] || any(m[k]); if (any(m.brake)) out[p].tumble = 1; }
  pollGamepads(out);
  const now = realNow(), hands = [0, 0], ease = 1 - Math.pow(0.6, dt * 60); for (const p of [0, 1]) tilt[p].joy = false;
  const joys = JC.list.filter(j => j.ok && !j.quiet && (j.player === 0 || j.player === 1)); for (const j of joys) if (JC.inHand(j, now)) hands[j.player]++;
  for (const j of joys) {   // 여러 개면 손에 든 것 중 가장 크게 기울인 것
    const p = j.player, c = out[p], m = JMAP[j.kind] || JMAP.R, hold = (j.hold || 0) | (j.tap || 0); for (const k of ['gas', 'brake', 'drift', 'nitro']) c[k] = c[k] || !!(hold & m[k]); { const y = j.stick ? JC.stickAxes(j).y : 0; if (Math.abs(y) > 0.6) c.tumble = -Math.sign(y); } { const k = human(p); j.soft = k && hopNear(k) ? 0.65 : 1; }   // 점프대에서는 살짝 휘둘러도 알게
    if (JC.laid(j, PADS.usedAt(p), now)) continue; tilt[p].joy = true; if (hands[p] && !JC.inHand(j, now)) continue;
    const st = joySteer(p, j); if (c.joySteer === null || Math.abs(st) > Math.abs(c.joySteer)) c.joySteer = st;
  }
  for (const p of [0, 1]) {
    const c = out[p]; if (c.joySteer !== null) { tilt[p].v += (c.joySteer - tilt[p].v) * ease; c.steer += tilt[p].v; } c.steer = clamp(c.steer, -1, 1); c.gasBtn = c.gas; c.ease = false; if ((settings.autoGas || settings.help[p]) && !c.brake) { c.ease = !c.gas; c.gas = true; }
    const aim = tilt[p].joy ? tilt[p].angle : c.steer * 75; wheel[p] += (aim - wheel[p]) * (tilt[p].joy ? 1 - Math.pow(0.45, dt * 60) : 1 - Math.pow(0.75, dt * 60));
    const k = human(p); if (k && !k.done && !k.auto) Object.assign(k.ctl, c);
    if (selectOpen() && tilt[p].joy && hands[p] && !sel[p].ready && !selCPU(p)) { const v = c.joySteer || 0, ts = tiltSel[p]; if (Math.abs(v) < 0.25) ts.dir = 0; else if (Math.abs(v) > 0.55 && (ts.dir !== Math.sign(v) || clock - ts.at > 0.6)) { ts.dir = Math.sign(v); ts.at = clock; selMove(p, ts.dir); } }   // 기울여서 고르기
  }
}
function pollGamepads(out) {
  for (const gp of PADS.frame()) {
    const pi = gp.player, now = gp.buttons.map(b => b.pressed), prev = padPrev[gp.index] || [], [ax, ay] = gp.axes, rise = i => now[i] && !prev[i]; padPrev[gp.index] = now;
    if (COUCH && COUCH.pad(gp)) continue;
    if (selectOpen()) {
      const st = padSel[gp.index] || (padSel[gp.index] = {}), dir = { l: now[14] || ax < -0.6, r: now[15] || ax > 0.6, u: now[12] || ay < -0.7, d: now[13] || ay > 0.7 };
      if (dir.l && !st.l) selMove(pi, -1); if (dir.r && !st.r) selMove(pi, 1); if (dir.u && !st.u) selPaint(pi, -1); if (dir.d && !st.d) selPaint(pi, 1); padSel[gp.index] = dir;
      if (rise(0) || rise(9)) selReady(pi, true); if (rise(1)) selBack(pi); if (rise(2)) toggleHelp(pi); if (rise(3)) selPaint(pi, 1); continue;
    }
    if (rise(9) && racingNow() && !game.paused) { pause(); continue; }
    if ((rise(0) || rise(9)) && (menuOpen() || resultOpen() || game.paused)) { onConfirm(); continue; }
    const c = out[pi]; c.steer += now[14] ? -1 : now[15] ? 1 : Math.abs(ax) > 0.12 ? Math.sign(ax) * Math.pow((Math.abs(ax) - 0.12) / 0.88, 1.25) : 0;   // 살짝 밀 때는 더 살살
    c.gas = c.gas || now[0] || now[7]; c.brake = c.brake || now[1] || now[6]; c.drift = c.drift || now[5] || now[2]; c.nitro = c.nitro || now[4] || now[3]; if (now[12] || now[13] || Math.abs(ay) > 0.6) c.tumble = now[13] || !now[12] && ay > 0 ? 1 : -1;   // 묘기: 스틱 아래 = 뒤로 · 위 = 앞으로 공중제비
  }
}
const SELKEYS = { KeyA: [0, -1], KeyD: [0, 1], KeyW: [0, 0], KeyS: [0, 9], ArrowLeft: [1, -1], ArrowRight: [1, 1], ArrowUp: [1, 0], ArrowDown: [1, 9], KeyJ: [1, -1], KeyL: [1, 1], KeyI: [1, 0], KeyK: [1, 9] }, HELPKEYS = { KeyE: 0, KeyO: 1 };
window.addEventListener('keydown', e => {
  sfxInit(); keys.add(e.code); taps.add(e.code); if (e.repeat) return; if (e.code in KEYOF) PADS.keyed(two() ? KEYOF[e.code] : 0);
  if (e.code === 'KeyF') { toggleFull(); return; } const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
  if (selectOpen()) {
    if (e.code === 'Escape') { toMenu(); return; } if (enter) { e.preventDefault(); selReady(0, true); selReady(1, true); return; } if (e.code in HELPKEYS) { toggleHelp(two() ? HELPKEYS[e.code] : 0); return; }
    const m = SELKEYS[e.code]; if (m) { e.preventDefault(); const p = two() ? m[0] : 0; if (m[1] === 9) selPaint(p, 1); else if (m[1]) selMove(p, m[1]); else selReady(p, !sel[p].ready); } return;
  }
  if (e.code === 'Escape') { if (game.paused) resume(); else if (resultOpen()) { if (!resultWait()) goMenu('btnMenu'); } else if (!game.demo) pause(); return; }
  if (enter) { e.preventDefault(); onConfirm(); return; }
  if (racingNow() && (GAME_KEYS.has(e.code) || e.ctrlKey)) e.preventDefault();   // 경주 중엔 화면 스크롤·브라우저 단축키가 안 끼어들게
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); taps.clear(); });

// ---------- 조이콘 ----------
function assignJoyCons() { JC.single = !two(); JC.assign(); }
function onJoyButtons(pi, m, jc) {
  if (selectOpen()) { const map = JMAP[jc && jc.kind] || JMAP.R; if (m & (map.brake | B.MINUS)) selBack(pi); else if (m & (map.drift | map.nitro)) selPaint(pi, 1); else selReady(pi, true); return; }
  if (racingNow() && !game.paused) { if (m & (B.PLUS | B.MINUS)) pause(); return; } onConfirm();
}
const jcHelp = new Map();   // 차 고르기: 조이콘 스틱을 위아래로 밀면 아이 도움 (고르기는 기울여서)
function pollJoyHelp() { if (!selectOpen()) { jcHelp.clear(); return; } for (const jc of JC.list) { if (!jc.ok || !jc.stick) continue; const { x, y } = JC.stickAxes(jc), was = jcHelp.has(jc) ? jcHelp.get(jc) : true, on = Math.abs(y) > 0.7 && Math.abs(x) < 0.4; if (on && !was) toggleHelp(jc.player); jcHelp.set(jc, on || (was && Math.abs(y) > 0.4)); } }
JC.on('buttons', (pi, m, jc) => onJoyButtons(pi, m, jc));
JC.on('change', () => renderSlots());
// 점프대에서 휙 → 휘두른 쪽으로 묘기: 핸들처럼 돌리면 옆으로 빙글, 위(아래)로 젖히면 뒤로(앞으로) 공중제비, 옆으로 돌리면 팽이.  r = 사람의 오른쪽(긴 축) · u = 위 · 앞 = u × r 둘레로 돈 빠르기를 견줌
function flickOf(p, jc) {
  const w = jc && jc.w, u = jc && jc.up; if (!w || !u) return 1; const e = (jc.kind === 'L' ? -1 : 1) * (settings.flip[p] ? -1 : 1);
  const [k, v] = [[3, w.x * e], [2, (w.y * u.z - w.z * u.y) / (Math.hypot(u.y, u.z) || 1) * e], [1, -(w.x * u.x + w.y * u.y + w.z * u.z)]].reduce((a, b) => (Math.abs(b[1]) > Math.abs(a[1]) ? b : a)); return v < 0 ? -k : k;
}
JC.on('swingstart', (pi, t, jc) => { const c = human(pi); if (c && game.state === 'race' && !game.paused && !c.done && !c.auto) c.ctl.flick = flickOf(pi, jc); });

// ============================================================
// 메뉴 · 차 고르기 · 일시정지 · 결과
// ============================================================
const hideOverlays = (...ids) => { for (const id of ids) $(id).classList.add('hidden'); }, openOf = id => !$(id).classList.contains('hidden'), menuOpen = () => openOf('menu'), resultOpen = () => openOf('result'), selectOpen = () => openOf('select');
const sel = [{ ready: false, at: -9 }, { ready: false, at: -9 }]; let selStartAt = 0;
// 랜덤 코스: 봉지에서 하나씩 꺼냄 → 다 돌 때까지 안 겹치고, 새 봉지의 첫 코스도 방금 코스와 다름. dice = 지금 뽑힌 코스 (-1 아직)
let dice = -1, bag = [];
function roll() { if (!bag.length) bag = shuffle(TRACKS.map((_, i) => i).filter(i => i !== course)); return dice = bag.pop(); }
const oneCourse = () => (settings.random && dice >= 0 ? dice : settings.course), homeCourse = () => (settings.cup ? CUPS[settings.cup].set[0] : oneCourse()), freshCourse = () => (settings.random && !settings.cup ? roll() : homeCourse());   // homeCourse: 메뉴와 차 고르기의 뒤에 보이는 코스 (컵이면 첫 코스)
const goSelect = () => freshSelect('btnStart'), freshSelect = id => { if (!building) build(id, freshCourse(), openSelect); };   // '차 고르기' · '차 바꾸기': 랜덤이면 여기서 코스가 뽑힘
const selCPU = i => !two() && i === 1;
function openSelect() {
  setDemoPaused(false); sfxInit(); saveSettings(); game.demo = false; game.paused = false; game.state = 'select'; game.stateT = clock; game.told = false; selStartAt = 0; cup.on = false;
  hideOverlays('menu', 'result', 'pause'); $('select').classList.remove('hidden'); HUD.show(false); assignJoyCons(); switchCourse(homeCourse());
  for (const i of [0, 1]) { sel[i].ready = selCPU(i); sel[i].at = -9; } showroom(); renderSelect();
}
function showroom() {   // 출발선 위에 고른 차만 세워 둠. 둘이면 서로 안 보이게 멀리 떨어뜨리고 화면을 반씩
  ghost = null;
  const hum = two() ? [0, 1] : [0]; cars = hum.map((p, k) => { const m = settings.cars[p], look = paintOf(m, settings.paint[p]), c = DR.makeCar(k, m, p); c.s = 14 + k * 90; c.color = look.color; c.neon = look.neon; return c; });
  if (SC && !HEADLESS) { SC.setCars(cars.map(c => ({ model: c.model, paint: c.color, neon: c.neon }))); if (FX) FX.clear(); }
}
function selBack(i) { if (game.state !== 'select') return; if (sel[i].ready && !selCPU(i)) selReady(i, false); else if (!sel[1 - i].ready || selCPU(1 - i)) toMenu(); }
function selMove(i, d, force) { if (game.state !== 'select' || selCPU(i) || (sel[i].ready && !force)) return; settings.cars[i] = mod(settings.cars[i] + d, CARS.length); settings.paint[i] = 0; selChanged(i); }
function selPaint(i, d, force) { if (game.state !== 'select' || selCPU(i) || (sel[i].ready && !force)) return; settings.paint[i] = mod(settings.paint[i] + d, 8); selChanged(i); }
function selChanged(i) { sel[i].ready = false; sel[i].at = sight; selStartAt = 0; saveSettings(); showroom(); sfx('tick'); if (FX && !HEADLESS && SC.cars[i]) flash(i); renderSelect(); }
function flash(i) { view.flash = i; }
function selReady(i, on) { if (game.state !== 'select' || selCPU(i) || sel[i].ready === on) return; sel[i].ready = on; if (on) { sfx('ready'); sel[i].at = sight; } else selStartAt = 0; if (sel[0].ready && sel[1].ready && !selStartAt) selStartAt = clock + 1.1; renderSelect(); }
function toggleHelp(i) { if ((game.state !== 'select' && !game.paused) || selCPU(i)) return; settings.help[i] = !settings.help[i]; const c = human(i); if (c && game.paused) { c.help = settings.help[i]; if (c.help) c.helped = true; } saveSettings(); sfx('tick'); renderHelp(); }
function renderHelp() { for (const i of [0, 1]) for (const id of ['selu', 'pauh']) { const b = $(id + i), on = settings.help[i]; b.textContent = `${id === 'pauh' ? `${N.who(i)} ` : ''}아이 도움 ${on ? '켬' : '끔'}`; if (id === 'selu') b.dataset.key = PADS.helpKey(i, 'EO'[i]); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); b.classList.toggle('hidden', selCPU(i)); } }
const STATS = ['최고 속도', '가속', '핸들링', '니트로'];
function selHint(i) {
  const n = sel[i].ready && howKeys(i); if (n) return `달릴 때 버튼: ${n.drift} 드리프트 · ${n.nitro} 니트로 · ${n.brake} 브레이크`.replace(/ 버튼 /g, ' ');
  if (tilt[i].joy) { if (tilt[i].upright) return '조이콘을 가로로 눕혀서 핸들처럼 잡아 주세요'; const a = Math.round(tilt[i].angle); return `핸들 확인: ${a > 2 ? `오른쪽 ${a}°` : a < -2 ? `왼쪽 ${-a}°` : '가운데'} · 기울여서 고르기 · 오른쪽 버튼 준비 · 위 버튼 색`; }
  const { pad } = PADS.grip(i); if (pad) return `${PADS.padHint(pad)} · ↑↓ 색`; return PADS.keyHint(i === 0 ? '키보드 A·D로 고르고 S 색 · W 준비' : '키보드 ←·→로 고르고 ↓ 색 · ↑ 준비');
}
function renderSelect() {
  $('selc1').classList.toggle('hidden', !two());
  for (const i of [0, 1]) {
    const m = settings.cars[i], ch = CARS[m], look = paintOf(m, settings.paint[i]); $('seln' + i).textContent = ch.name; $('seld' + i).textContent = ch.desc; $('sels' + i).textContent = sel[i].ready ? '준비 완료!' : `${m + 1} / ${CARS.length}`; $('selc' + i).classList.toggle('rd', sel[i].ready); $('selr' + i).textContent = sel[i].ready ? '준비 취소' : '준비';
    $('selb' + i).innerHTML = STATS.map((t, k) => `<li><span>${t}</span><i style="--v:${ch.stat[k] / 5}"></i></li>`).join('');
    $('selp' + i).innerHTML = Array.from({ length: 8 }, (_, k) => { const c = paintOf(m, k); return `<i class="${k === settings.paint[i] ? 'on' : ''}" style="background:${c.color};box-shadow:0 0 0 2px ${c.neon}"></i>`; }).join(''); $('selc' + i).style.setProperty('--glow', look.neon); $('selh' + i).textContent = selHint(i);
  }
  $('selWhere').textContent = settings.cup ? CUPS[settings.cup].name : TRACKS[course].name;   // '불꽃 협곡, 어떤 차로 달릴까요?' — 랜덤으로 뽑힌 코스도 여기서 알게 됨
  renderHelp(); $('selMsg').textContent = selStartAt ? '출발선으로!' : two() ? '둘 다 준비되면 출발!' : '준비되면 출발!';
}
let hintT = 0;
function updateSelectHints() { if (!selectOpen() || realNow() - hintT < 0.15) return; hintT = realNow(); for (const i of [0, 1]) { const el = $('selh' + i), txt = selHint(i), b = $('selu' + i), key = PADS.helpKey(i, 'EO'[i]); if (el.textContent !== txt) el.textContent = txt; if (b.dataset.key !== key) b.dataset.key = key; } }

function startRace() {
  setDemoPaused(false); sfxInit(); saveSettings(); game.demo = false; game.paused = false; selStartAt = 0; hideOverlays('menu', 'result', 'pause', 'select'); switchCourse(cup.on ? cupSet()[cup.race] : oneCourse()); assignJoyCons(); setupRace(false);
  game.state = 'countdown'; game.stateT = clock; game.goT = tr.t0 = clock + 5.4; game.cd = 4; game.bigOff = 0; keysT = 0; snd.tempo = 1; snd.final = false; snd.gear = [1, 1]; A.tempo(1);
  HUD.start({ two: two(), tr, cars, laps: game.laps, ghost: ghost ? ghostTag() : '' }); HUD.show(true); HUD.big(TRACKS[course].name, 'where', cup.on ? `${CUPS[cup.no].name} ${cup.race + 1} / ${cupSet().length}` : `${game.laps}바퀴${ghost ? ` · ${ghost.kind === 'near' ? ghostTag() : ghostName()}${ghost.tape ? ` ${fmt2(ghost.tape.t)}` : ''}` : ''}`); game.bigOff = clock + 2.2;
}
function toMenu() {
  if (TOUR) { TOUR.leave(); return; }
  setDemoPaused(false); game.demo = true; game.paused = false; selStartAt = 0; cup.on = false; near = null; hideOverlays('pause', 'result', 'select'); $('menu').classList.remove('hidden'); HUD.show(false); switchCourse(homeCourse()); setupRace(true); game.state = 'race'; game.goT = clock; snd.tempo = 1; A.tempo(1); motorsOff(); syncMenu();
}
function pause(why) {   // why 'lost': 컨트롤러가 끊겨서 멈춤
  if (game.state === 'finish') { showResult(); return; }   // 다 들어온 뒤에는 멈추는 대신 바로 결과로 (멈췄다가 나가면 승패와 컵 점수가 안 남으니까)
  if (game.paused || !racingNow()) return; pausedAt = realNow(); pauseHold = why === 'lost' ? 2 : 1; game.paused = true; $('pause').classList.remove('hidden'); motorsOff(); renderPauseKeys(); $('pauseInfo').textContent = gfxInfoText(); renderHelp();
  $('pauseSub').textContent = cup.on ? `${CUPS[cup.no].name} ${cup.race + 1}번째 코스예요. 나가면 컵이 끝나요.` : '차는 그대로 기다리고 있어요.'; $('btnQuit').textContent = TOUR ? TOUR.quit : cup.on ? '컵 그만두기' : '경주 설정으로';
}
function resume() { if (!game.paused) return; game.paused = false; $('pause').classList.add('hidden'); dropTaps(); for (const c of cars) if (c.human >= 0) c.prev.held = true; }   // '계속 달리기'를 누른 그 버튼으로 니트로가 나가지 않게
const resultWait = () => realNow() - (game.resultReal || 0) <= 1.5, pauseWait = () => game.paused && realNow() - pausedAt < pauseHold;   // 뜬 직후엔 연타하던 버튼을 안 받음
function onConfirm() { if (resultOpen()) { if (!resultWait()) resultNext(); return; } if (game.paused) { resume(); return; } if (menuOpen()) goSelect(); }
function renderPauseKeys() { $('pauseKeys').innerHTML = [0, 1].map(p => { const n = human(p) && howKeys(p, true); return PADS.keyLine(p, n && [[n.drift, '드리프트'], [n.nitro, '니트로'], [n.brake, '브레이크']]); }).join(''); }

function showResult() {
  game.state = 'result'; game.stateT = clock; game.resultReal = realNow(); const order = DR.ranks(cars), run = clock - game.goT, hum = order.filter(c => c.human >= 0), best = hum[0], pairUp = two() && hum.length === 2, tag = c => (c.human >= 0 ? N.who(c.human) : c === ghost ? ghostTag() + (ghost.kind === 'best' && ghost.who ? ' 유령' : '') : 'CPU');
  let prev = 0; const time = c => { const t = c.done ? c.finishT : c.out ? 0 : run + (tr.len * game.laps - c.s) / Math.max(20, c.s / run); prev = Math.max(prev, t); return c.out ? '—' : fmt2(c.done ? t : prev); };   // 아직 달리는 컴퓨터 차는 지금까지의 빠르기로 어림
  const rival = !ghost ? 0 : ghost.done ? ghost.finishT : ghost.tape ? ghost.tape.t : run + (tr.len * game.laps - ghost.s) / Math.max(20, ghost.s / run), late = c => c.finishT - rival;   // rival: 유령이 들어온(들어올) 때
  cupScore(order); const who = c => (pairUp ? `${N.who(c.human)} ` : ''), last = cupLast(), mid = cupMid(), CUP = CUPS[cup.no], luck = settings.random && !cup.on, total = cup.on ? standings() : order, lead = total.find(c => c.human >= 0), rank = total.indexOf(lead) + 1;   // total: 컵이면 종합 순위
  $('resEyebrow').textContent = last ? `${CUP.en} · FINAL` : mid ? `${CUP.en} · RACE ${cup.race + 1} / ${CUP.set.length}` : `${TRACKS[course].en} · ${game.laps} LAPS`;
  $('resTitle').textContent = last ? who(lead) + (rank === 1 ? `${CUP.name} 우승!` : `종합 ${rank}위!`) : mid ? `${who(best)}${best.place}등${best.done ? ' 골인' : ''}! +${POINTS[best.place - 1]}점` : ghost && best.done && !pairUp ? (late(best) <= 0 ? (ghost.kind === 'near' ? '아까보다 빨라졌어요!' : `${ghostName()}을 이겼어요!`) : late(best) < 2 ? `${late(best).toFixed(2)}초 차이! 아까워요` : ghost.kind === 'near' ? `아까보다 ${late(best).toFixed(1)}초 늦었어요` : `${ghostName()}이 ${late(best).toFixed(1)}초 빨랐어요`) : ghost && pairUp ? `${N.who(best.human)} 승리!` : pairUp ? (best.place === 1 ? `${N.who(best.human)} 우승!` : `${N.who(best.human)} 승리! · ${best.place}등`) : best.place === 1 ? '1등! 우승이에요!' : best.done ? `${best.place}등으로 골인!` : `시간 끝! ${best.place}등이에요`;
  $('resBody').innerHTML = (cup.on ? cupTable(total, tag) : '<ol class="result-list">' + order.map(c => `<li class="${c.human >= 0 ? 'me p' + (c.human + 1) : c === ghost ? 'spirit' : ''}"><b>${c.place}등</b><i style="background:${c.color}"></i><span class="who">${c.name}</span><span class="tag">${tag(c)}</span><span class="time">${time(c)}</span></li>`).join('') + '</ol>') + (ghost && !pairUp ? splits(best) : '') + (pairUp && !mid ? N.versus('neon', lead.human) : '');   // 컵은 세 코스를 다 달려야 한 판
  const recs = [], r = recOf(course); for (const c of hum) { if (c.newLap && c.best <= r.lap) recs.push(`${who(c)}가장 빠른 바퀴 ${fmt2(c.best)}`); if (c.newRace) recs.push(`${who(c)}${game.laps}바퀴 ${fmt2(c.finishT)}`); }   // 둘이 번갈아 깬 바퀴 기록은 마지막까지 남은 쪽만
  if (last) { const top = total.find(c => c.human >= 0 && !cup.aided[c.human]), n = top ? cup.pts[top.i] : 0; if (n > cupBest(cup.no)) { REC[CUP.key] = n; STORE.set('neon.records', REC); recs.push(`${who(top)}${CUP.name} ${n}점`); } }
  const old = [r.lap ? `바퀴 ${fmt2(r.lap)}` : '', r.race && r.race[game.laps] ? `${game.laps}바퀴 ${fmt2(r.race[game.laps])}` : ''].filter(Boolean), kept = ghost && hum.find(c => c.newTape), then = ghost ? nextGhost(best) : '', line = kept ? `★ ${who(kept)}${kept.newRace ? '새 기록' : '기록'} ${fmt2(kept.finishT)}! 이제 이 달리기가 유령이에요` : recs.length ? `★ 새 기록! ${recs.join(' · ')}` : then ? then : last && cupBest(cup.no) ? `${CUP.name} 최고 ${cupBest(cup.no)}점` : old.length ? `${TRACKS[course].name} 최고 기록 · ${old.join(' · ')}` : '';
  $('resRecord').textContent = line; $('resRecord').classList.toggle('hidden', !line); $('resRecord').classList.toggle('new', recs.length > 0 || !!kept);
  const won = hum.filter(c => c.trophy).map(c => ({ ...c.trophy, name: TRACKS[course].name })), gold = last && newTrophy(CUP.key, rank); if (last) stickLook(lead); if (gold) won.push({ ...gold, name: CUP.name }); if (won.length) sfx('jingle', won.some(t => t.p === 1));
  $('resTrophy').innerHTML = won.map(t => `<span class="t${t.p}"><svg aria-hidden="true" class="icon"><use href="#i-${t.crown ? 'crown' : 'trophy'}"/></svg>${t.name} ${t.crown ? '왕관! 어려움에서 1등' : `${t.was ? `${TROPHY[t.was]} → ` : ''}${TROPHY[t.p]} 트로피!`}</span>`).join(''); $('resTrophy').classList.toggle('hidden', !won.length);
  // 단추: 컵 도중이면 다음 코스 · 그만두기만 (차는 끝까지 그대로)
  $('btnAgain').innerHTML = mid ? `다음 코스 · ${TRACKS[CUP.set[cup.race + 1]].name} <span aria-hidden="true">→</span>` : `${last ? '컵 한 번 더!' : luck ? '다음 랜덤 코스!' : '한 판 더!'} <span aria-hidden="true">↗</span>`; $('resHint').textContent = `${PADS.goText()} = ${mid ? '다음 코스' : last ? '컵 한 번 더' : luck ? '다음 랜덤 코스' : '다시 달리기'}`;
  $('btnNext').textContent = luck ? '이 코스 한 번 더' : `다음 코스 · ${TRACKS[nextOf()].name}`; $('btnNext').classList.toggle('hidden', cup.on); $('btnReselect').textContent = '차 바꾸기'; $('btnReselect').classList.toggle('hidden', mid); $('btnMenu').textContent = mid ? '컵 그만두기' : '경주 설정';
  $('result').classList.remove('hidden'); if (TOUR) TOUR.dress(PADS.goText()); HUD.show(false); motorsOff(); A.tempo(1); const show = last ? total : order; lineUp(show, show.filter(c => c.human >= 0));
  view.joy = (ghost ? best.done && late(best) <= 0 : (last ? rank : best.place) <= 3) || pairUp; view.prize = last ? (rank <= 3 ? rank : 0) : won.length ? won[0].p : 0;   // 차 위에 뜨는 트로피: 컵이 끝났을 때와 코스 트로피를 새로 받았을 때
}
// 바퀴마다 유령과 견준 시간
const splits = c => { const g = ghost.tape ? ghost.tape.laps : ghost.laps; return '<p class="splits">' + c.laps.map((t, k) => { const e = g[k] ? t - g[k] : null; return `<span>${k + 1}바퀴 <b>${fmt2(t)}</b>${e === null ? '' : ` <em class="${e <= 0 ? 'good' : 'late'}">${e <= 0 ? '−' : '+'}${Math.abs(e).toFixed(2)}</em>`}</span>`; }).join('') + '</p>'; };
// 컵 순위표: 종합 순위 · 차 · 코스마다 등수 칸(금·은·동) · 점수 (+방금 얻은 점수)
const cupTable = (list, tag) => '<ol class="result-list cup-list">' + list.map((c, k) => {
  const pl = cup.places[c.i], set = cupSet(), said = set.map((i, q) => (pl[q] ? `${TRACKS[i].name} ${pl[q]}등` : '')).filter(Boolean).join(', '), chips = set.map((i, q) => `<u class="${pl[q] ? 'm' + Math.min(pl[q], 4) : 'todo'}">${pl[q] || ''}</u>`).join('');
  return `<li class="${c.human >= 0 ? 'me p' + (c.human + 1) : ''}"><b>${k + 1}위</b><i style="background:${c.color}"></i><span class="who">${c.name}</span><span class="tag">${tag(c)}</span><span class="races" role="img" aria-label="${said}">${chips}</span><span class="pts">${cup.pts[c.i]}점<small>+${POINTS[pl[cup.race] - 1]}</small></span></li>`;
}).join('') + '</ol>';
// 누른 표시부터 보여 준 뒤에 다른 코스를 세움 (느린 TV에서는 1~2초 걸림). 벌써 서 있는 코스면 바로
let building = false;
function build(id, to, go) {
  if (building) return; if (course === to) { go(); return; } building = true; const b = $(id), was = b.innerHTML, still = resultOpen() ? resultOpen : menuOpen() ? menuOpen : () => game.paused; b.textContent = '코스를 세우는 중…';
  requestAnimationFrame(() => requestAnimationFrame(() => { building = false; if (still()) go(); if (id === 'btnStart') b.innerHTML = was; }));
}
const nextOf = () => (course + 1) % TRACKS.length, goMenu = id => build(id, homeCourse(), toMenu);
function resultNext() {   // 결과 화면 첫 단추 · Enter: 컵의 다음 코스 / 컵 한 번 더 / 한 판 더(랜덤이면 새로 뽑은 코스) / 놀자컵의 다음 종목
  if (TOUR) TOUR.next(); else if (cupMid()) build('btnAgain', cupSet()[cup.race + 1], () => { cup.race++; startRace(); }); else if (cup.on) build('btnAgain', cupSet()[0], () => startCup(cup.no)); else if (!building) build('btnAgain', settings.random ? roll() : course, startRace);
}
function nextCourse() { if (building) return; if (settings.random) { startRace(); return; } const to = nextOf(); settings.course = to; saveSettings(); build('btnNext', to, startRace); }   // 같은 차로 바로 다음 코스에
// 결과 화면 뒤: 출발선 앞에 모두 세워 둠. 가장 잘한 사람 차가 맨 앞 가운데, 둘이면 다른 사람 차가 그 옆
function lineUp(order, hum) {
  const SPOT = [[25, 0], [19.4, -3.7], [18.8, 3.7], [12.6, 0.3], [12, -6], [11.6, 6]]; view.hero = hum[0].i;
  if (ghost && hum.length < 2) SPOT.splice(1, 1);   // 혼자면 유령은 성적판에 안 가리는 쪽에
  [...hum, ...order.filter(c => c.human < 0)].forEach((c, k) => Object.assign(c, { s: SPOT[k][0], d: SPOT[k][1], h: 0, vh: 0, v: 0, dir: 0, slip: 0, steer: k % 2 ? 0.5 : -0.5, drift: 0, roll: 0, pitch: 0, boost: 0, boostT: 0, brakeV: 0, air: false, jump: false, trick: 0 }));   // trick: 묘기를 부리던 차가 뒤집힌 채 서 있지 않게
  if (FX && !HEADLESS) FX.clear();
}

// ---------- 버튼 이름 (쥔 것에 맞게) ----------
const KEYNAMES = [{ steer: 'A · D', gas: 'W', brake: 'S', drift: 'Space', nitro: 'E' }, { steer: '← · →', gas: '↑', brake: '↓', drift: '/', nitro: '. >' }], SIDENAMES = { gas: '오른쪽 버튼', brake: '아래 버튼', drift: '위 버튼', nitro: '왼쪽 버튼' };
function howKeys(p, fresh) {
  const { kind, btn } = PADS.grip(p, fresh); if (kind === 'joy' || kind === 'side') return { steer: kind === 'joy' ? '기울이기' : '스틱', ...SIDENAMES };
  if (kind === 'pad') return { steer: '스틱', gas: btn(PADS.tv ? 7 : 0), brake: btn(PADS.tv ? 6 : 1), drift: btn(5), nitro: btn(4) }; return kind === 'key' ? KEYNAMES[p] : null;   // 키보드는 Ctrl도 되지만 안내는 안 함(창에서 가속 W와 겹치면 탭 닫기) · TV는 A·B를 리모컨으로도 받아서 위쪽 버튼으로
}
function renderSlots() {
  const el = $('slots'); if (!el) return; el.innerHTML = [0, 1].map(pi => { const solo = !two() && pi === 1, inputs = solo ? ['컴퓨터 차 다섯 대와 달리기'] : PADS.withKeys([...JC.list.filter(j => j.player === pi).map(j => JC.stateText(j)), ...PADS.labels(pi)], pi === 0 ? '키보드 W·A·S·D' : '키보드 방향키'); return `<div class="slot"><span class="badge b${pi + 1}">${solo ? 'CPU' : N.who(pi)}</span><div style="flex:1;min-width:0"><div style="font-size:15px">${inputs.join(' · ')}</div><div class="row" style="margin-top:6px;flex-wrap:nowrap"><div class="steer-meter"><i id="m${pi}"></i></div><span id="s${pi}" class="small" style="min-width:150px"></span></div></div></div>`; }).join('');
}
function updateSlotMeters() {
  if (!menuOpen()) return; if (realNow() - gfx.infoT > 0.25) { gfx.infoT = realNow(); const t = gfxInfoText(), el = $('gfxInfo'); if (el.textContent !== t) el.textContent = t; }
  for (const pi of [0, 1]) { const m = $('m' + pi), s = $('s' + pi); if (!m || !s) continue; const pad = tilt[pi].joy ? null : PADS.mine(pi), v = tilt[pi].joy ? tilt[pi].v : pad ? clamp(pad.axes[0], -1, 1) : 0; m.style.left = (50 + v * 46) + '%'; let txt = pad ? PADS.pressText(pi) || '버튼을 눌러 보세요' : ''; if (tilt[pi].joy) txt = tilt[pi].upright ? '가로로 잡아 주세요' : `핸들 ${v > 0.05 ? '오른쪽' : v < -0.05 ? '왼쪽' : '가운데'} ${Math.round(Math.abs(tilt[pi].angle))}°`; if (s.textContent !== txt) s.textContent = txt; }
}
function showWarn(t) { const w = $('hidWarn'); w.textContent = t; w.classList.toggle('hidden', !t); }
const LAPSEC = [40, 40, 37, 38, 40, 45], LUCK = { name: '랜덤 코스', en: 'SURPRISE ROAD', hint: '판마다 어디가 나올지 몰라요' }, raceTime = () => { const n = Math.max(1, Math.round(settings.laps * (settings.cup ? CUPS[settings.cup].set.reduce((a, i) => a + LAPSEC[i], 0) : settings.random ? 40 : LAPSEC[settings.course]) / 30)); return '약 ' + [n >> 1 ? `${n >> 1}분` : '', n % 2 ? '30초' : ''].filter(Boolean).join(' '); };
function courseThumbs() {   // 코스 단추에 길 모양 (글을 못 읽어도 모양으로 고르게)
  document.querySelectorAll('#courseRow button[data-course]').forEach(b => {
    if (!(b.dataset.course in TRACKS) || !b.insertAdjacentHTML || b.querySelector('.course-thumb')) return; const t = TK.make(+b.dataset.course), W = 46, H = 32, pad = 3, P = t.P; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < t.n; i++) { x0 = Math.min(x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]); z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]); }
    const k = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (z1 - z0)), ox = (W - (x1 - x0) * k) / 2, oz = (H - (z1 - z0) * k) / 2, X = i => (ox + (P[i * 3] - x0) * k).toFixed(1), Z = i => (oz + (P[i * 3 + 2] - z0) * k).toFixed(1); let d = ''; for (let i = 0; i < t.n; i += 6) d += `${i ? 'L' : 'M'}${X(i)} ${Z(i)}`;
    b.insertAdjacentHTML('afterbegin', `<svg class="course-thumb" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}Z"/><circle cx="${X(0)}" cy="${Z(0)}" r="2.8"/></svg>`);
  });
}
function ghostHint(luck) {   // 메뉴에서: 누구의 몇 초짜리 유령과 달리게 되나
  if (luck) return ' · 유령 차와'; const p = GH.peek(TRACKS[settings.course].id, settings.laps), who = p ? N.who.tidy(p.who) : ''; return p ? ` · ${who ? `${who}의 ` : ''}유령 ${fmt2(p.t)}` : ' · 첫 판은 길잡이 유령과';
}
function syncMenu() {
  const on = (id, f) => document.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle('on', f(b))), put = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; }, k = settings.cup, luck = settings.random, c = k ? CUPS[k] : luck ? LUCK : TRACKS[settings.course], r = luck ? {} : recOf(settings.course), pick = k ? CUPS[k].key : luck ? 'random' : String(settings.course), best = cupBest(k);
  on('modeRow', b => b.dataset.mode === settings.mode); on('lvRow', b => (b.dataset.lv === 'ghost' ? settings.ghost : !settings.ghost && +b.dataset.lv === settings.level)); on('lapRow', b => +b.dataset.laps === settings.laps); on('courseRow', b => b.dataset.course === pick); on('qRow', b => b.dataset.q === settings.quality);
  put('courseNo', k ? 'CUP' : luck ? '?' : String(settings.course + 1).padStart(2, '0')); put('courseName', c.name); put('courseEn', c.en); put('courseFact', k ? c.set.map(i => TRACKS[i].name).join(' → ') : c.hint); put('lapHint', k ? `세 코스를 ${settings.laps}바퀴씩 모두 ${raceTime()}${best ? ` · 최고 ${best}점` : ''}` : `${c.name} · ${settings.laps}바퀴에 ${raceTime()}${settings.ghost ? ghostHint(luck) : r.lap ? ` · 최고 바퀴 ${fmt2(r.lap)}` : ''}`);
  put('mode2p', settings.ghost ? '화면을 나눠서, 유령 차와' : '화면을 나눠서, 2인 + CPU'); put('mode1p', settings.ghost ? '유령 차와 단둘이' : 'CPU 차 다섯 대와 함께');
  document.querySelectorAll('#courseRow button').forEach(b => { const v = b.dataset.course, t = trophyOf(v in TRACKS ? TRACKS[v].id : v); b.dataset.won = t ? String(t.p) : ''; b.dataset.crown = crowned(t) ? '1' : ''; b.title = crowned(t) ? '왕관 · 어려움에서 1등' : t ? `${TROPHY[t.p]} 트로피` : ''; });
  $('steer').value = settings.steerAngle; $('steerV').textContent = settings.steerAngle + '°'; $('autoGas').checked = !!settings.autoGas; for (const i of [0, 1]) $('flip' + i).checked = settings.flip[i];
  for (const [id, k] of VOL) { $(id).value = Math.round(A.vol[k] * 100); $(id + 'V').textContent = Math.round(A.vol[k] * 100) + '%'; } $('gfxInfo').textContent = gfxInfoText(); renderSlots();
}

// ============================================================
// 그래픽 단계 · 화면 크기 · 카메라
// ============================================================
const Q = { high: { label: '높음', maxW: 1920, bloom: true }, mid: { label: '보통', maxW: 1600, aa: true }, low: { label: '낮음', maxW: 1280, lite: true }, lowest: { label: '최저', maxW: 960, lite: true } };   // bloom 번지는 빛 · lite 길에 비치는 빛을 간단히
const gfx = { level: 'mid', autoLevel: PADS.tv ? 'low' : 'high', locked: false, pending: null, prevFps: 0, acc: 0, frames: 0, dispAcc: 0, dispFrames: 0, dispFps: 0, ignoreUntil: 0, note: '', infoT: 0, stall: 0 };
const G = { ok: typeof THREE !== 'undefined' && !HEADLESS, r: null, aa: null, lost: false, w: 1, h: 1, pr: 1 }, view = { cams: SC && !HEADLESS ? [SC.newCam(), SC.newCam()] : [], flash: -1, hero: 0, joy: false, prize: 0, fireT: 0, shotT: 0, shot: 0, of: 0 };
const levelFor = q => (q === 'auto' ? gfx.autoLevel : Q[q] ? q : 'lowest');
function initRenderer(aa) {
  const canvas = document.createElement('canvas'); canvas.id = 'gl'; canvas.setAttribute('aria-label', '네온 드리프트 경주 화면'); let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: aa, powerPreference: 'high-performance', stencil: false }); } catch (e) { console.warn('WebGL을 만들 수 없음', e); return false; }
  SC.dropPost(); if (G.r) { try { G.r.dispose(); G.r.forceContextLoss(); } catch (e) { /* 무시 */ } } const prev = $('gl'); if (prev) prev.replaceWith(canvas); else $('neonStage').prepend(canvas); r.setClearColor(0x000000, 1); G.r = SC.renderer = r; G.aa = aa; G.lost = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (G.r === r) G.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { if (G.r === r) { G.lost = false; SC.dropPost(); } }); return true;
}
const canBloom = () => { const r = G.r; return !!r && r.capabilities.isWebGL2 && !!(r.extensions.has('EXT_color_buffer_half_float') || r.extensions.has('EXT_color_buffer_float')); };
function resize(force) {
  const lv = Q[gfx.level] || Q.mid, stage = $('neonStage'), w = Math.max(1, (stage && stage.clientWidth) || window.innerWidth), h = Math.max(1, (stage && stage.clientHeight) || window.innerHeight), grown = stage && stage.getBoundingClientRect && stage.clientWidth && N.screen ? N.screen.rect(stage).width / stage.clientWidth : 1, dpr = (window.devicePixelRatio || 1) * clamp(grown || 1, 1, 2), pr = Math.max(0.25, Math.min(dpr, lv.maxW / w));
  HUD.resize(); if (force !== true && G.w === w && G.h === h && G.pr === pr) return; G.w = w; G.h = h; G.pr = pr; if (G.r) { G.r.setPixelRatio(pr); G.r.setSize(w, h, false); } for (const c of view.cams) c.snap = true;
}
function applyQuality(level) {
  if (!G.ok) { gfx.note = '3D를 켤 수 없어요 (크롬 설정 > 시스템 > 그래픽 가속 사용 켜기)'; resize(); return; } const q = Q[level];
  if ((!G.r || G.aa !== !!q.aa) && !initRenderer(!!q.aa)) { G.ok = false; gfx.note = '3D를 켤 수 없어요 (크롬 설정 > 시스템 > 그래픽 가속 사용 켜기)'; showWarn('이 컴퓨터에서 3D 그래픽을 켤 수 없어서 달릴 수 없어요. 크롬 설정 > 시스템 > "그래픽 가속 사용"을 켜 주세요.'); return; }
  SC.bloom = !!q.bloom && canBloom(); if (!SC.bloom) SC.dropPost(); SC.setLite(!!q.lite); gfx.level = level; gfx.ignoreUntil = realNow() + 2.5; gfx.acc = gfx.frames = 0; resize(true);
}
function gfxInfoText() { const lv = Q[gfx.level] || Q.mid; let s = `지금 ${lv.label}${settings.quality === 'auto' ? ' (자동)' : ''} · ${Math.round(G.w * G.pr)}×${Math.round(G.h * G.pr)} · ${Math.round(gfx.dispFps || 0)}fps`; if (gfx.note) s += ` — ${gfx.note}`; return s; }
// 자동: 경주 중 2.5초마다 재서 47 미만이면 한 단계씩 낮춤 (낮춰도 그대로면 그래픽 탓이 아니라서 되돌림)
const AUTO_ORDER = ['high', 'mid', 'low', 'lowest'];
function trackPerf(dt) {
  if (!(dt > 0 && dt < 1)) return; gfx.stall = dt >= 0.25 ? gfx.stall + 1 : 0; if (gfx.stall && gfx.stall < 4) return;
  gfx.dispAcc += dt; gfx.dispFrames++; if (gfx.dispAcc >= 0.5) { gfx.dispFps = gfx.dispFrames / gfx.dispAcc; gfx.dispAcc = gfx.dispFrames = 0; }
  if (settings.quality !== 'auto' || gfx.locked || !racingNow() || game.paused || realNow() < gfx.ignoreUntil || document.hidden) { gfx.acc = gfx.frames = 0; return; }
  gfx.acc += dt; gfx.frames++; if (gfx.acc < 2.5) return; const fps = gfx.frames / gfx.acc; gfx.acc = gfx.frames = 0; autoStep(fps);
}
function autoStep(fps) {
  if (gfx.pending) { const from = gfx.pending; gfx.pending = null; if (fps < gfx.prevFps * 1.12) { gfx.locked = true; gfx.autoLevel = from; applyQuality(from); gfx.note = '그래픽을 낮춰도 그대로라 원래대로 둠' + (PADS.tv ? '' : ' (TV 출력이 30Hz면 1920×1080 60Hz로)'); HUD.toast(PADS.tv ? '그래픽을 낮춰도 그대로라 원래대로 뒀어요' : '그래픽 문제는 아니라서 원래대로 — 화면 주사율을 확인해 보세요'); return; } }
  const i = AUTO_ORDER.indexOf(gfx.level); if (fps < 47 && i >= 0 && i < AUTO_ORDER.length - 1) { gfx.pending = gfx.level; gfx.prevFps = fps; gfx.autoLevel = AUTO_ORDER[i + 1]; applyQuality(gfx.autoLevel); HUD.toast(`느려서 그래픽을 '${Q[gfx.autoLevel].label}'(으)로 낮췄어요`); }
}

// 화면마다 카메라 하나. 차 고르기·출발 전·결승선 뒤에는 차 둘레를 도는 카메라
function cameras(dt) {
  const [a, b] = view.cams, t = sight, full = { x: 0, y: 0, w: 1, h: 1 }, st = game.state;
  if (st === 'select') { const n = cars.length, half = n === 2, out = []; cars.forEach((c, k) => { const cs = view.cams[k], spin = Math.exp(-Math.max(0, t - sel[k].at) * 2.6); SC.orbit(cs, k, { a: 0.62 + k * 0.4 + t * 0.32 + (sel[k].at > -9 ? spin * 1.6 : 0), R: (half ? 9 : 7.6) + spin * 0.6, h: 1.35, y: half ? -0.6 : -0.5, fov: half ? 44 : 38 }); out.push({ cs, x: half ? k * 0.5 : 0, y: 0, w: half ? 0.5 : 1, h: 1, car: k, other: -1 }); }); return out; }
  if (game.demo) {   // 메뉴 뒤 시범: 몇 초마다 다른 차 · 다른 자리에서
    if (t > view.shotT) { view.shotT = t + 6.5; view.shot = (view.shot + 1) % 4; view.of = Math.floor(Math.random() * Math.min(4, cars.length)); a.snap = true; } const k = view.shot, i = view.of, u = 1 - (view.shotT - t) / 6.5;
    if (k % 2 === 0) SC.chase(a, i, dt, {}); else SC.orbit(a, i, k === 1 ? { a: 0.35 + u * 0.5, R: 7, h: 1.1, y: 0.3, fov: 50 } : { a: 1.2 + u * 1.5, R: 6.4, h: 1.5, y: 0.35, fov: 52 }); return [{ cs: a, ...full, car: i, other: -1 }];
  }
  if (st === 'result') {   // 앞에서 좌우로 천천히 오가며. 성적판이 오른쪽에 있으면 차를 왼쪽으로
    const side = G.w >= 1000 && G.w > G.h * 1.2; SC.orbit(a, view.hero, { a: -0.42 + Math.sin((clock - game.stateT) * 0.3) * 0.42, R: view.prize ? 9.2 : 8.8, h: 1.55, y: (side ? 0.5 : -0.4) + (view.prize ? 0.45 : 0), fov: 42, pan: side ? 0.27 : 0 });
    if (view.joy && dt > 0) { const fire = t > view.fireT; if (fire) view.fireT = t + 0.9 + Math.random() * 1.1; FX.rain(view.hero, dt, fire); } return [{ cs: a, ...full, car: view.hero, other: -1 }];
  }
  const hum = cars.filter(c => c.human >= 0).sort((p, q) => p.human - q.human), wide = hum.length === 2;
  return hum.map((c, k) => {
    const cs = view.cams[k], o = hum[1 - k], sd = c.d >= 0 ? 1 : -1; SC.chase(cs, c.i, dt, { wide, shake: game.shake[c.human], roll: clamp(-c.slip * 0.05, -0.05, 0.05) });
    if (st === 'countdown') { const q = clock - game.stateT, m = 1 - smooth((q - 0.9) / 1.6); if (m > 0) SC.orbit(cs, c.i, { a: sd * (0.55 + smooth(q / 2.5) * 2.3), R: 6.2, h: 0.9 + q * 0.35, y: 0.45, fov: wide ? 34 : 50 }, m); }
    else if (c.done || c.auto) { const q = clock - (c.shotT || game.stateT); SC.orbit(cs, c.i, { a: Math.PI - sd * smooth(q / 5) * 2.4 - q * 0.05, R: 6.6, h: 1.4, y: 0.4, fov: wide ? 34 : 50 }, smooth(q / 1.6)); }
    return { cs, x: 0, y: wide ? (k ? 0 : 0.5) : 0, w: 1, h: wide ? 0.5 : 1, car: c.i, other: o ? o.i : -1 };
  });
}
const pose = { s: 0, d: 0, h: 0, yaw: 0, dir: 0, roll: 0, pitch: 0, turn: 0, twist: 0, flip: 0, steer: 0, spin: 0, brake: 0, boost: 0, v: 0 };
function renderFrame(dt) {
  if (!G.r || G.lost || !tr) return; ND.gfx.U.uTime.value = sight; ND.gfx.U.uClock.value = clock - tr.t0; const still = game.paused || demoHeld;
  for (const c of cars) { const st = c.pose || (c.pose = Object.assign({}, pose)); st.s = c.s; st.d = c.d; st.h = c.h; st.dir = c.dir; st.yaw = c.dir + c.slip; st.roll = c.roll; st.pitch = c.pitch; { const q = c.trick ? clamp(c.trickT / c.trickN, 0, 1) : 0, a = q * q * (3 - 2 * q) * Math.PI * 2 * Math.sign(c.trick), w = Math.abs(c.trick); st.turn = w === 1 ? a : 0; st.twist = w === 2 ? a : 0; st.flip = w === 3 ? a : 0; } st.steer = c.drift ? c.steer * 0.4 - c.drift * 0.5 : c.steer; st.spin = c.spin; st.brake = game.state === 'countdown' ? 0.6 : c.brakeV; st.boost = c.boost; st.v = c.v; if (c === ghost) st.fade = c.goneAt === undefined || game.state === 'result' ? 1 : clamp(1 - (clock - c.goneAt) / 0.9, 0, 1); st.bob = c.v > 3 && !c.air ? Math.sin(sight * 23 + c.i) * 0.004 * Math.min(1, c.v / 40) : 0; SC.place(c.i, st); }
  if (view.flash >= 0) { const c = cars[view.flash]; if (c) FX.event({ k: 'pad', i: c.i, p: 1 }, c); view.flash = -1; }
  SC.prize(view.hero, game.state === 'result' ? view.prize : 0, sight);
  const vs = cameras(still ? 0 : dt); FX.tick(still ? 0 : dt, cars); SC.render(vs, G.w, G.h);
  if (ghost && game.state !== 'result') vs.forEach((v, k) => { const at = v.car < 0 || ghost.goneAt !== undefined ? null : SC.spot(v, ghost.i, 1.75); HUD.ghostTag(cars[v.car].human, at && at[2] > 7 && at[2] < 170 && at[0] > 0.02 && at[0] < 0.98 && at[1] > 0.02 && at[1] < 0.9 ? at : null); });   // 유령 위의 이름
}
// 버튼 알려 주기: 출발 신호를 기다리는 동안 저마다 쥔 것에 맞는 이름으로. 니트로는 세 번 써 볼 때까지 칸 옆에도. 로켓 스타트는 두 번 해낼 때까지 언제 어느 버튼을 누르는지. 묘기도 두 번 해낼 때까지 점프대 앞에서
const known = [0, 0], launched = [0, 0], stunts = [0, 0]; let keysT = 0;
const hopNear = c => c.air && c.jump && !c.trick || tr.ramps.some(r => { const ds = TK.mod(r.s + r.l - c.s, tr.len); return ds < 110 && c.d > r.a - 0.6 && c.d < r.b + 0.6; });   // 점프대로 달려가는 중 · 막 떠오름
function showKeys() {
  if (realNow() - keysT < 0.2) return; keysT = realNow(); const wait = game.state === 'countdown';
  for (const p of [0, 1]) {
    const c = human(p); if (!c) continue; const n = howKeys(p);
    if (tilt[p].joy && tilt[p].upright && !c.done && !c.auto) HUD.keys(p, [['조이콘', '가로로 눕혀서 핸들처럼 잡아 주세요']], !wait);
    else if (wait && n && launched[p] < 2 && game.cd === 1) HUD.keys(p, [[n.gas, '지금 꾹! 로켓 스타트']]);
    else if (!wait && n && stunts[p] < 2 && !c.help && !c.done && !c.auto && hopNear(c)) HUD.keys(p, [tilt[p].joy ? ['조이콘', '뛰면 휙! 공중 묘기'] : [n.drift, '뛰면 눌러요! 공중 묘기']], true);
    else HUD.keys(p, wait && n ? [[n.steer, '핸들'], ...(settings.autoGas || c.help ? [] : [[n.gas, '가속']]), [n.drift, '드리프트'], [n.nitro, '니트로'], [n.brake, '브레이크'], ...(launched[p] < 2 ? [[n.gas, '1이 뜨면 꾹!']] : [])] : null);
    HUD.nitroKey(p, n && !wait && !c.done && !c.auto && known[p] < 3 && c.nitro >= 1 && c.boostT <= 0 ? n.nitro : '');
  }
}
function hudFrame() { if (game.demo || game.state === 'select' || game.state === 'result') return; showKeys(); if (game.bigOff && clock > game.bigOff) { game.bigOff = 0; HUD.big(''); } HUD.update(clock, { time: game.state === 'countdown' ? 0 : clock - game.goT, wheel, gap: ghost && game.state !== 'countdown' && clock - game.goT > 1.2 ? gapOf : null }); }

// ============================================================
// 시작
// ============================================================
if (N.screen) N.screen.keys = [...GAME_KEYS, 'Escape'];
const toggleFull = () => { if (N.screen) N.screen.full(); };
window.addEventListener('beforeunload', e => { if (racingNow() && !(TOUR && TOUR.gone)) { e.preventDefault(); e.returnValue = ''; } });
function pickCourse(i) {   // 누른 표시부터 보여 준 뒤에 코스를 세움 (느린 TV에서는 1~2초 걸림)
  settings.cup = Math.max(0, CUPS.findIndex(c => c && c.key === i)); settings.random = i === 'random'; if (settings.cup) settings.ghost = false; if (i in TRACKS) settings.course = +i; dice = course; saveSettings();   // 랜덤을 고르면 뒤의 코스는 그대로 (뽑기는 '차 고르기'를 누를 때)
  syncMenu(); const load = $('stageLoading'); if (load && course !== homeCourse()) load.classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => { if (game.demo && course !== homeCourse()) { switchCourse(homeCourse()); setupRace(true); } if (load) load.classList.remove('on'); }));
}
function bindMenu() {
  const each = (id, f) => document.querySelectorAll(`#${id} button`).forEach(b => { b.onclick = () => f(b); });
  each('modeRow', b => { settings.mode = b.dataset.mode; assignJoyCons(); syncMenu(); saveSettings(); }); each('lvRow', b => { settings.ghost = b.dataset.lv === 'ghost'; if (!settings.ghost) settings.level = +b.dataset.lv; else if (settings.cup) { settings.course = CUPS[settings.cup].set[0]; settings.cup = 0; } syncMenu(); saveSettings(); }); each('lapRow', b => { settings.laps = +b.dataset.laps; syncMenu(); saveSettings(); }); each('courseRow', b => pickCourse(b.dataset.course));
  each('qRow', b => { settings.quality = b.dataset.q; saveSettings(); gfx.locked = false; gfx.pending = null; gfx.note = ''; if (settings.quality === 'auto') gfx.autoLevel = PADS.tv ? 'low' : 'high'; applyQuality(levelFor(settings.quality)); syncMenu(); });
  $('steer').oninput = e => { settings.steerAngle = +e.target.value; syncMenu(); saveSettings(); }; $('autoGas').onchange = e => { settings.autoGas = e.target.checked; saveSettings(); }; for (const i of [0, 1]) $('flip' + i).onchange = e => { settings.flip[i] = e.target.checked; saveSettings(); };
  for (const [id, k] of VOL) { $(id).oninput = e => { sfxInit(); A.setVolume(k, e.target.value / 100); $(id + 'V').textContent = e.target.value + '%'; }; $(id).onchange = () => { if (k === 'sfx') A.boost(); else if (k === 'crowd') A.applause(0.35); }; }
  $('btnSwap').onclick = () => { JC.swapped = !JC.swapped; STORE.set('swapped', JC.swapped); assignJoyCons(); }; $('btnStart').onclick = goSelect; $('btnHome').onclick = () => { location.href = '../../index.html'; }; $('btnFull').onclick = toggleFull; $('btnResume').onclick = resume; $('btnQuit').onclick = () => goMenu('btnQuit'); $('btnRestart').onclick = () => { resume(); startRace(); }; $('btnAgain').onclick = resultNext; $('btnNext').onclick = nextCourse; $('btnReselect').onclick = () => freshSelect('btnReselect'); $('btnMenu').onclick = () => goMenu('btnMenu'); $('btnSelBack').onclick = toMenu;
  document.querySelectorAll('#select [data-p], #pause [data-p]').forEach(b => { b.onclick = () => { const i = +b.dataset.p; if (b.dataset.help) toggleHelp(i); else if (b.dataset.d) selMove(i, +b.dataset.d, true); else if (b.dataset.c) selPaint(i, 1, true); else selReady(i, !sel[i].ready); }; });
  $('btnConnect').onclick = async () => { sfxInit(); const r = await JC.connect(); showWarn(r.error || ''); };
  document.addEventListener('click', e => { const a = document.activeElement; if (e.detail > 0 && a && a.matches && a.matches('button, summary, input[type=checkbox], input[type=range]')) a.blur(); });   // 마우스로 누른 단추에 초점이 남아 게임 키가 막히지 않게
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && !(COUCH && COUCH.byPad())) pause(); }); window.addEventListener('pointerdown', () => sfxInit()); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }); window.addEventListener('resize', resize);
}
let lastTs = 0;
function frame(ts) {   // 화면이 바뀌는 때(ts)로 재야 움직임이 고름
  const dt = lastTs ? Math.max(0, (ts - lastTs) / 1000) : 0; lastTs = ts;
  try { update(dt); renderFrame(Math.min(dt, 0.1)); hudFrame(); updateSlotMeters(); updateSelectHints(); } catch (e) { console.error(e); }
  trackPerf(dt); requestAnimationFrame(frame);
}
bindMenu(); courseThumbs();
if (settings.quality !== 'auto' && !Q[settings.quality]) gfx.note = '테니스의 2D 설정이라 가장 가벼운 3D로 달려요';
applyQuality(levelFor(settings.quality)); syncMenu();
if (!JC.supported) showWarn(PADS.noHidText()); else if (location.protocol === 'file:') showWarn('파일로 열면 조이콘 연결이 막혀요. 키보드 테스트는 OK — 조이콘은 인터넷 주소나 start-game.bat으로 열어주세요.');
assignJoyCons(); JC.start(); switchCourse(homeCourse()); setupRace(true); game.goT = clock; if (TOUR) { openSelect(); TOUR.hello(); } requestAnimationFrame(frame);

// 시험용
window.__ND = { gapOf, game, settings, sel, tilt, wheel, keys, taps, gfx, G, Q, view, LEVELS, T, update, render: renderFrame, hudFrame, startRace, toMenu, openSelect, pause, resume, selMove, selPaint, selReady, selBack, toggleHelp, onConfirm, resultWait, pauseWait, setDemoPaused, showResult, readInputs, joySteer, human, setupRace, switchCourse, advance, rubber, paintOf, recOf, raceTime, applyQuality, autoStep, levelFor, howKeys, renderPauseKeys, updateSelectHints, revOf, pickCourse, goSelect, CUPS, cup, startCup, standings, resultNext, nextCourse, trophyOf, newTrophy, homeCourse, POINTS,
  get cars() { return cars; }, get tr() { return tr; }, get course() { return course; }, get REC() { return REC; }, joycon: JC, setClock: f => { realNow = f; } };
})();
