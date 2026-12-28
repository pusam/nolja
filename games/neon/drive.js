/* ============================================================
 * 네온 드리프트 — 달리기 규칙 (화면·소리 없이 숫자만. 시험하기 쉽게 따로 둠)
 *
 *  차 자리는 길을 따라 잼: s 출발선부터 달린 거리(계속 늘어남) · d 길 가운데에서 오른쪽으로 · h 길 위로 (m)
 *    v 빠르기 (m/s) · dir 가는 쪽 (길 방향에서 오른쪽으로 몇 rad) · slip 차 머리가 그보다 더 돌아간 각도 (드리프트)
 *  핸들을 끝까지 꺾었을 때 도는 빠르기 = 접지력 ÷ 속도 → 빠를수록 크게 돔. 급한 굽이는 드리프트(더 잘 돎)나 브레이크로
 *  드리프트하면 니트로가 차고, 오래 끌다 놓으면 짧은 부스트. 앞차 꽁무니(바람 덜 받는 자리)도 니트로가 참
 *
 *  컴퓨터 차도 사람과 똑같은 규칙으로 달림: pilot()이 핸들·가속·드리프트를 대신 누를 뿐
 *  step(cars, tr, dt, now, ev)   ev에 일어난 일 { k: 'wall' 'bump' 'drift' 'mini' 'nitro' 'pad' 'jump' 'land' 'draft' 'near' 'burn' 'wisp' 'trick' 'stunt', i, p, o }
 *
 *  길 위의 것들 (track.js의 traps · wisps)
 *    불기둥 · 별똥별: T초마다 한 번. WARN초 동안 바닥의 동그라미가 조여들고, 그 뒤 HOT초 동안 닿으면 덜컥 튀며 느려짐. 언제인지는 경기 시계로만 정해져서 두 화면이 같음
 *    도깨비불: 지나가면 니트로가 참. 사람마다 따로 (앞사람이 먹어도 뒷사람 것은 남음)
 *
 *  공중 묘기: 점프대에서 떠 있는 동안(뛰기 ASK초 전부터) 조이콘을 휙 흔들거나 드리프트 버튼을 누르면 한 바퀴 돌고, 내려앉을 때 부스트.
 *    도는 쪽: ±1 팽이처럼 · ±2 옆으로 · 3 뒤로 공중제비 · -3 앞으로 공중제비. ctl.flick에 넣어 주면 그대로(조이콘을 휘두른 쪽), 버튼이면 핸들과 ctl.tumble(스틱 아래 1 · 위 -1)로. 도는 시간은 떠 있을 시간에 맞춰서 늘 다 돌고 내려옴
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, TR = ND.track, { clamp, sample } = TR;
  const K = { ASSIST: 0.3, GRAV: 25, CARL: 4.5, CARW: 2.0, EDGE: 1.02, MINI: [0.9, 1.9], MINIT: [0.55, 1.05], PADT: 1.0, NMAX: 3, SLIPT: 0.55, EASE: 0.79, HAND: 0.2, AGAIN: 5 };
  const TRAP = { WARN: 1.3, HOT: 1.0, AGAIN: 2.5, SLOW: 0.66, HELP: 0.9, HOP: 5.2 }, WISP = { BACK: 6, FILL: 0.09, MAX: 32, R: 2.4 };
  const TRICK = { ASK: 0.45, LEFT: 0.3, FLIP: 0.5, SPIN: 0.66, BOOST: 1.0, FILL: 0.22, ALL: [1, -1, 2, -2, 3, -3] };
  const heat = (tr, z, now) => TR.mod(now - tr.t0 + z.o, z.T) - TRAP.WARN, hotIn = (tr, z, a, b) => { const h = heat(tr, z, a); return h < TRAP.HOT && h + b - a > 0 || h + b - a > z.T; };   // 솟은 지 몇 초 (-면 알리는 중) · a~b초 사이에 뜨거운 때가 있나

  // 차 여섯 대: stat = [최고 속도, 가속, 핸들링, 니트로] (1~5)
  const CARS = [
    { id: 'comet', name: '혜성', desc: '골고루 잘하는 차', shape: 'comet', color: '#ff2358', neon: '#19e3ff', stat: [4, 3, 3, 3] },
    { id: 'bolt', name: '번개', desc: '작고 날쌔서 굽이에 강해요', shape: 'bolt', color: '#ffd21f', neon: '#ff2e9a', stat: [2, 5, 5, 2] },
    { id: 'blaze', name: '불꽃', desc: '직선에서 으르렁', shape: 'blaze', color: '#ff6a13', neon: '#ffb13b', stat: [5, 2, 2, 4] },
    { id: 'wave', name: '파도', desc: '미끄러지듯 오래 드리프트', shape: 'wave', color: '#12c4d6', neon: '#7dffb0', stat: [3, 3, 4, 4] },
    { id: 'wedge', name: '유성', desc: '니트로가 가장 세요', shape: 'wedge', color: '#8a3dff', neon: '#ff2e9a', stat: [4, 2, 2, 5] },
    { id: 'summit', name: '봉우리', desc: '힘세고 잘 안 밀려요', shape: 'summit', color: '#35e070', neon: '#fff06a', stat: [2, 4, 4, 3] },
  ];
  ND.CARS = CARS;
  const specOf = m => { const [t, a, h, n] = ND.CARS[m].stat; return { top: 62.6 + t * 1.5, acc: 17.5 + a * 1.7, grip: 28.5 + h * 1.35, fill: 0.84 + n * 0.06, dur: 1.72 + n * 0.14, mass: 1 }; };
  function makeCar(i, model, human) {
    return { i, model, human, spec: specOf(model), s: 0, d: 0, h: 0, vh: 0, v: 0, dir: 0, slip: 0, steer: 0, drift: 0, driftT: 0, charge: 0, nitro: human >= 0 ? 1 : 0.6, boostT: 0, boostP: 0, boost: 0, draft: 0, draftOn: false, draftAt: -9, burnT: -9, dareT: -9, wispT: -9, wispN: 0, care: 1, askT: -9, askK: 0, jump: false, trick: 0, trickT: 0, trickN: 1, flair: 0.6, air: false, airT: 0, pad: -9, brakeV: 0, roll: 0, pitch: 0, spin: 0, wallT: -9, bumpT: -9, near: {},
      ctl: { steer: 0, gas: false, brake: false, drift: false, nitro: false, tumble: 0, flick: 0 }, prev: { drift: false, nitro: false, held: false }, help: false, ai: human < 0, skill: 1, lane: 0, laneT: 0, lineK: 1, band: 1, done: false, finishT: 0, laps: [], lapT: 0, place: i + 1, maxV: 0, driftSum: 0 };
  }

  // 자리마다 낼 만한 빠르기: 굽이에서 버틸 만큼 + 앞 굽이에 맞춰 미리 줄임
  function profile(tr) {
    const n = tr.n, v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = Math.min(90, Math.sqrt(66 / Math.max(1e-4, Math.abs(tr.bend[i]))));
    for (let q = 0; q < 2; q++) for (let i = n - 1; i >= 0; i--) { const w = v[(i + 1) % n]; v[i] = Math.min(v[i], Math.sqrt(w * w + 2 * 24 * tr.ds)); }
    tr.pace = v; return v;
  }

  const turnMax = c => Math.min(2.1, c.spec.grip / Math.max(c.v, 9));
  function pilot(c, tr, cars, now) {   // 핸들을 대신 잡음 (컴퓨터 차 · 메뉴 뒤 시범 · 결승선을 지난 차)
    const v = c.v, u = c.ctl, look = 9 + v * 0.42, k = sample(tr, tr.k, c.s + v * 0.06), wall = tr.W - 1.5; if (now > c.laneT) { c.laneT = now + 1.5 + Math.random() * 3; c.lane = (Math.random() - 0.5) * 3.4; }
    let want = clamp(sample(tr, tr.line, c.s + look) * c.lineK + c.lane, -wall, wall);
    for (const o of cars) { if (o === c || o.done) continue; const ds = o.s - c.s; if (ds > 0.5 && ds < 13 + Math.max(0, v - o.v) * 1.3 && Math.abs(o.d - c.d) < 2.5) { const side = o.d > 0.8 ? -1 : o.d < -0.8 ? 1 : c.d >= o.d ? 1 : -1; want = clamp(o.d + side * 2.9, -wall, wall); } }
    const hot = []; tr.traps.forEach((z, i) => {   // 닿을 때쯤 뜨거울 자리들. care: 알아채는 만큼 (자리와 바퀴마다 정해짐)
      const ds = TR.mod(z.s - c.s + 5, tr.len) - 5, q = Math.max(v, 14), t = now + Math.max(0, ds - 4) / q; if (ds > 14 + v * 1.8 || !hotIn(tr, z, t - 0.2, t + 8 / q + 0.2)) return;
      if (c.care >= 1 || TR.mod(Math.sin(c.i * 12.9 + i * 78.2 + Math.floor(c.s / tr.len) * 37.7) * 43758.5, 1) <= c.care) hot.push([ds, z]);
    });
    const far = look * 0.9, at = (x, ds) => { const a = c.d - x, q = Math.max(0, ds) / far; return x + (a + (a + c.dir * far) * q) * Math.exp(-q); }, free = x => hot.reduce((f, [ds, z]) => (Math.abs(at(x, ds) - z.d) < z.r + 1.3 ? Math.min(f, ds) : f), 200);   // x 쪽으로 틀 때 ds 앞에서 있을 자리 · 몇 m 앞까지 안 걸리나
    if (free(want) < 200) { let top = free(want); for (const [, z] of hot) for (const e of [2.4, 4.4]) for (const x of [z.d - z.r - e, z.d + z.r + e]) { const n = free(x) - Math.abs(x - c.d) * 0.5; if (Math.abs(x) <= wall && n > top) { top = n; want = x; } } }
    const err = Math.atan2(want - c.d, look) - c.dir, need = err * 3.4 + v * k * Math.cos(c.dir) / (1 - c.d * k) - K.ASSIST * k * v, w0 = turnMax(c), q = need / w0;
    if (!c.drift) { u.steer = clamp(q, -1, 1); u.drift = Math.abs(q) > 1.12 && v > 26 && Math.abs(k) > 0.0045; } else { const inn = (q * c.drift - 1.15) / 0.75; u.steer = clamp(inn, -1, 1) * c.drift; u.drift = q * c.drift > 0.62; }
    const sk = c.skill * c.band, pace = sample(tr, tr.pace, c.s + v * 0.12) * sk, over = v - pace; u.brake = over > 5; u.gas = !u.brake && over < 1.5;
    u.nitro = c.nitro >= 1 && c.boostT <= 0 && !c.drift && sample(tr, tr.pace, c.s + 70) * sk > 60 && sample(tr, tr.pace, c.s + 150) * sk > 52 && Math.sin(now * 0.7 + c.i * 2.1) > 0.1;
  }

  function step(cars, tr, dt, now, ev) {
    const say = (k, c, p = 1, o) => { if (ev) ev.push({ k, i: c.i, p, o }); };
    // 앞차 꽁무니 · 스치기
    for (const c of cars) {
      let on = false; if (c.v > 34 && !c.air) for (const o of cars) { if (o === c) continue; const ds = o.s - c.s, ad = Math.abs(o.d - c.d); if (ds > 4.6 && ds < 27 && ad < 1.6 && o.v > 30) on = true; }
      const was = c.draft; c.draft = clamp(c.draft + (on ? dt / K.SLIPT : -dt * 2.2), 0, 1); c.draftOn = c.draft >= 1; if (c.draftOn && was < 1 && now - c.draftAt > K.AGAIN) { c.draftAt = now; say('draft', c); }   // 앞차가 흔들려서 잠깐 끊긴 것은 새로 안 알림
      if (c.draftOn) c.nitro = Math.min(K.NMAX, c.nitro + 0.16 * dt * c.spec.fill);
    }
    for (const c of cars) {
      const u = c.ctl, p = c.prev, sp = c.spec, k = sample(tr, tr.k, c.s), slope = sample(tr, tr.slope, c.s), help = c.help && !c.ai, W = tr.W - K.EDGE;
      // 핸들: 버튼으로 꺾어도 0.1초쯤 부드럽게. 조이콘 기울기는 거의 그대로
      c.steer += clamp(clamp(u.steer, -1, 1) - c.steer, -dt * 10, dt * 10); const st = c.steer;
      if (u.flick || u.drift && !p.drift) { c.askT = now; c.askK = u.flick; u.flick = 0; }   // 묘기 부탁 (뛰기 조금 전에 눌러도 됨)
      // 니트로
      if (!u.nitro) p.held = false;   // held: 메뉴에서 누르던 버튼 → 한 번 뗄 때까지 니트로가 안 나감
      if (u.nitro && !p.held && c.nitro >= 1 && c.boostT < (p.nitro ? 0.02 : 0.25)) { c.nitro -= 1; c.boostT += sp.dur; c.boostP = 1; say('nitro', c); }   // 누르고 있으면 다음 칸도 이어서
      // 드리프트 시작·끝
      if (!c.drift && u.drift && Math.abs(st) > 0.22 && c.v > 21 && !c.air && now - c.wallT > 0.35) { c.drift = Math.sign(st); c.driftT = c.charge = 0; say('drift', c); }
      if (c.drift && (!u.drift || c.v < 15 || c.driftT > 0.4 && st * c.drift < -0.92)) endDrift(c, say);
      // 빠르기
      const boosting = c.boostT > 0, top = sp.top * c.band * (1 + (boosting ? 0.25 * c.boostP : 0) + (c.draftOn ? 0.05 : 0)); let a = u.brake && !c.jump ? -36 : u.gas || boosting ? sp.acc * Math.max(0, 1 - Math.pow(c.v / top, 2.4)) * 1.35 : -6; if (boosting && c.v < top) a += 24; if (c.v > top) a = Math.min(a, (top - c.v) * (boosting ? 1 : 0.9)); if (!c.air) a -= slope * 7;
      if (help && !boosting) { const pace = sample(tr, tr.pace, c.s + c.v * 0.2) * 0.93; if (c.v > pace) a = Math.min(a, -22); }
      if (u.ease && !help && !boosting && !c.drift && !c.air && c.v > sample(tr, tr.pace, c.s + c.v * 0.2) * K.EASE) a = Math.min(a, -20);   // 자동 가속: 급한 굽이 앞에선 발을 살짝 뗌 (드리프트하면 그대로 달림)
      if (c.drift) a -= 1.2 + Math.abs(c.slip) * 7.5; c.v = Math.max(0, c.v + a * dt); c.boostT = Math.max(0, c.boostT - dt); c.brakeV += ((u.brake && c.v > 1 ? 1 : 0) - c.brakeV) * Math.min(1, dt * 14); c.boost += ((boosting ? c.boostP : 0) - c.boost) * Math.min(1, dt * 7); c.maxV = Math.max(c.maxV, c.v);
      // 도는 빠르기
      const w0 = turnMax(c) * (c.air ? 0.2 : 1); let w = st * w0;
      if (c.drift) { const inn = st * c.drift; c.driftT += dt; w = c.drift * w0 * (1.15 + 0.75 * inn); c.charge += dt * (0.55 + Math.abs(c.slip) * 0.9); c.driftSum += dt; c.nitro = Math.min(K.NMAX, c.nitro + (0.1 + 0.5 * Math.abs(c.slip)) * dt * sp.fill); }
      const slipT = c.drift ? c.drift * (0.30 + 0.27 * Math.max(-0.5, st * c.drift)) * Math.min(1, c.v / 38) : st * 0.055 * Math.min(1, c.v / 40); c.slip += (slipT - c.slip) * Math.min(1, dt * (c.drift ? 5.5 : 6.5));
      const as = help ? 0.96 : K.ASSIST, den = Math.max(0.35, 1 - c.d * k), roadW = c.v * k * Math.cos(c.dir) / den; w += as * k * c.v;
      c.dir += (w - roadW) * dt; if (!c.air) { const lazy = 1 - Math.min(1, Math.abs(st) * 1.3); c.dir -= c.dir * lazy * (help ? 3 : 1.5) * dt; if (help) { const lim = tr.W * 0.55, out = Math.abs(c.d) - lim; if (out > 0) c.dir -= Math.sign(c.d) * out * 0.35 * dt + c.dir * 1.2 * dt; } } if (!help && !c.ai && !c.air) { const sd = Math.sign(c.d), out = Math.abs(c.d) - tr.W * 0.6; if (out > 0 && c.dir * sd > 0) c.dir -= sd * Math.min(out, 3.5) * K.HAND * dt; }   // 벽 쪽으로 가고 있으면 아주 살짝 돌려 줌 (사람 차만)
        c.dir = clamp(c.dir, -0.95, 0.95);
      // 나아감
      const ds = c.v * Math.cos(c.dir) / den * dt; c.s += ds; c.d += c.v * Math.sin(c.dir) * dt; c.spin += c.v * dt / 0.355;
      // 벽
      if (Math.abs(c.d) > W) {
        const sd = Math.sign(c.d), hit = c.v * Math.sin(c.dir) * sd; c.d = sd * W;
        if (hit > 0) { if (hit > 2.2) { c.v *= 1 - Math.min(help ? 0.12 : 0.3, (hit - 1) * (help ? 0.008 : 0.016)); say('wall', c, hit); if (hit > 7 && c.drift) endDrift(c, say, true); c.wallT = now; c.dir = -c.dir * 0.22; } else { c.dir = Math.min(0, c.dir * sd) * sd - sd * 0.012; c.v -= c.v * 0.10 * dt; say('scrape', c, hit); } }
      }
      // 점프대 · 뜨기 · 내려앉기
      const L = TR.lift(tr, c.s, c.d); if (!c.air) { if (L > 0) { c.vh = (L - c.h) / dt; c.h = L; c.pitch += (0.12 - c.pitch) * Math.min(1, dt * 12); } else if (c.h > 0.35) { c.air = true; c.airT = 0; c.vh = clamp(c.vh, 2, 11); c.jump = true; c.trick = 0; if (help || c.ai && Math.random() < c.flair) { c.askT = now; c.askK = TRICK.ALL[Math.floor(Math.random() * 6)]; } say('jump', c, c.vh); if (c.drift) endDrift(c, say, true); } else { c.h = 0; c.vh = 0; } }   // 아이 도움이면 묘기도 저절로
      if (c.air) {
        if (c.jump && !c.trick && now - c.askT < TRICK.ASK) { const left = (c.vh + Math.sqrt(c.vh * c.vh + 2 * K.GRAV * Math.max(0, c.h))) / K.GRAV; if (left > TRICK.LEFT) { const w = c.askK || (Math.abs(st) > 0.35 ? Math.sign(st) * 2 : Math.sign(u.tumble) * 3 || 1); c.trick = Math.abs(w) === 3 && left < TRICK.FLIP ? Math.sign(w) : w; c.trickT = 0; c.trickN = Math.min(TRICK.SPIN, left * 0.92); say('trick', c, c.trick); } }
        if (c.trick) c.trickT += dt; c.airT += dt; c.vh -= K.GRAV * dt; c.h += c.vh * dt; c.nitro = Math.min(K.NMAX, c.nitro + 0.3 * dt);
        if (c.h <= L) { c.h = L; c.air = c.jump = false; say('land', c, -c.vh); c.vh = 0; if (c.trick) { const w = c.trick; c.trick = 0; c.boostT = Math.max(c.boostT, TRICK.BOOST); c.boostP = Math.max(c.boost, 0.9); c.nitro = Math.min(K.NMAX, c.nitro + TRICK.FILL * sp.fill); say('stunt', c, w); } }
      }
      // 부스트 발판
      const q = TR.mod(c.s, tr.len); if (!c.air) for (const z of tr.pads) if (q >= z.s - 0.5 && q <= z.s + z.l && Math.abs(c.d - z.d) < z.w + 0.9 && now - c.pad > 1.2) { c.pad = now; c.boostT = Math.max(c.boostT, K.PADT); c.boostP = Math.max(c.boost, 0.9); say('pad', c); }
      if (c.h < 1.3 && now - c.burnT > TRAP.AGAIN) for (const z of tr.traps) {
        const e = Math.abs(TR.mod(q - z.s + 9, tr.len) - 9), t = e < 9 ? heat(tr, z, now) : -1, out = Math.abs(c.d - z.d) - z.r; if (t < 0 || t >= TRAP.HOT) continue;
        if (out < 0.8 && e < z.r + 1.7) { c.burnT = now; if (c.drift) endDrift(c, say, true); c.v *= help ? TRAP.HELP : TRAP.SLOW; if (!help) { c.air = true; c.jump = false; c.trick = c.airT = 0; c.vh = TRAP.HOP; c.h = Math.max(c.h, 0.02); } say('burn', c, 1, z.k); break; }   // 아이 도움: 튀지 않고 조금만 느려짐
        if (out < 2.3 && e < 1.6 && now - c.dareT > 3) { c.dareT = now; c.nitro = Math.min(K.NMAX, c.nitro + 0.16 * sp.fill); say('near', c, 2, -1); }   // 바로 옆을 스쳐 지나감
      }
      if (c.human >= 0 && !c.done && c.h < 1.8) for (const w of tr.wisps) {
        if (Math.abs(TR.mod(q - w.s + 9, tr.len) - 9) > 2.4 || Math.abs(c.d - w.d) > WISP.R || now - w.at[c.human] < WISP.BACK) continue;
        w.at[c.human] = now; c.wispN = now - c.wispT < 1.2 ? c.wispN + 1 : 1; c.wispT = now; c.nitro = Math.min(K.NMAX, c.nitro + WISP.FILL * sp.fill); say('wisp', c, c.wispN, w.i);
      }
      // 몸 기울기 (보이는 것만)
      const acc = w * c.v; c.roll += (clamp(-acc * 0.0022, -0.09, 0.09) - c.roll) * Math.min(1, dt * 7); if (L <= 0) c.pitch += ((c.air ? clamp(c.vh * 0.012, -0.1, 0.12) : clamp(a * 0.0009, -0.03, 0.022)) - c.pitch) * Math.min(1, dt * 7);
      p.drift = u.drift; p.nitro = u.nitro;
    }
    contacts(cars, dt, now, say);
  }
  function endDrift(c, say, lost) { const lv = lost ? 0 : c.charge >= K.MINI[1] ? 2 : c.charge >= K.MINI[0] ? 1 : 0; c.drift = 0; c.driftT = 0; c.charge = 0; if (lv) { c.boostT = Math.max(c.boostT, K.MINIT[lv - 1]); c.boostP = Math.max(c.boost, 0.72); say('mini', c, lv); } }
  // 차끼리: 옆으로 스치면 서로 밀리고, 뒤에서 받으면 앞차가 밀려 나감
  function contacts(cars, dt, now, say) {
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j], ds = b.s - a.s, dd = b.d - a.d; if (Math.abs(ds) > 30 || Math.abs(a.h - b.h) > 1.1) continue; const ox = K.CARL - Math.abs(ds), oy = K.CARW - Math.abs(dd);
      if (ox > 0 && oy > 0) {
        const ma = a.human >= 0 ? 1.25 : 1, mb = b.human >= 0 ? 1.25 : 1, fa = mb / (ma + mb), fb = 1 - fa, fresh = now - a.bumpT > 0.3 || now - b.bumpT > 0.3; let p;
        if (oy < ox * 0.62) { const sd = dd >= 0 ? 1 : -1, rel = a.v * Math.sin(a.dir) - b.v * Math.sin(b.dir); a.d -= sd * oy * fa; b.d += sd * oy * fb; p = Math.max(0, rel * sd); const push = (1.5 + p * 0.55); a.dir -= sd * push * fa / Math.max(a.v, 20) * 1.6; b.dir += sd * push * fb / Math.max(b.v, 20) * 1.6; }
        else { const f = ds >= 0 ? b : a, r = ds >= 0 ? a : b, rel = r.v - f.v; r.s -= ox * 0.6; f.s += ox * 0.4; p = Math.max(0, rel); if (rel > 0) { const m = (r.v + f.v) / 2; r.v = Math.max(m - 2, r.v - rel * 0.75); f.v = Math.min(f.v + rel * 0.7 + 1, m + 3); } }
        if (fresh) { a.bumpT = b.bumpT = now; say('bump', a, p, b.i); say('bump', b, p, a.i); }
      } else if (ox > 0 && oy > -0.75 && Math.abs(a.v - b.v) > 5) { const f = a.v > b.v ? a : b, o = f === a ? b : a; if (!(now - f.near[o.i] < 4)) { f.near[o.i] = now; f.nitro = Math.min(K.NMAX, f.nitro + 0.14); say('near', f, 1, o.i); } }
    }
  }
  // 등수: 들어온 차는 들어온 차례, 나머지는 앞에 있는 차례
  function ranks(cars) { const l = cars.slice().sort((a, b) => (a.done && b.done ? a.finishT - b.finishT : a.done ? -1 : b.done ? 1 : b.s - a.s)); l.forEach((c, i) => { c.place = i + 1; }); return l; }

  ND.drive = { K, TRAP, WISP, TRICK, heat, specOf, makeCar, profile, pilot, step, ranks, turnMax };
})();
