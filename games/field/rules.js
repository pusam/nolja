/* ============================================================
 * 동물 운동회 — 종목마다의 규칙 (셈만. 그림·소리·입력은 모름)
 *
 *  new FD.Dash(o) · Tug · Gourd · Rope · Spoon · Relay        o { human [사람인가, …], level [컴퓨터 실력 0~2, …], help [아이 도움, …], rnd 난수, ready 출발까지 몇 초 }
 *    .step(dt)                     시간을 보냄
 *    .input(p, 무엇, 값, 늦은 초)    사람이 한 일. 늦은 초 = 누른 뒤 지난 시간 + 화면이 늦는 만큼 (그만큼 거슬러 올라가 셈)
 *        step 발 구르기 (값 { side 왼 -1 · 오 1, joy 조이콘인가 }) · jump 뛰기 · pull 당기기 · throw 던지기 (값 { aim -1~1, pow 0~1 }) · tilt 기울기 (값 [오른쪽 +, 앞 +], 1 = 30°) · hurry 서두르기 (값 참·거짓) · pass 바통 건네기
 *    .ev                           그 사이 일어난 일 [{ k, p, … }] (읽은 쪽에서 비움) — 'go' 출발 · 'over' 끝 …
 *    .ph 'ready' → 'play' → 'over' · .over { win 0 | 1, why } · .result(p) 기록 (숫자)
 *  컴퓨터도 사람과 똑같이 input()만 부름 → 같은 규칙으로 겨룸
 *  FD.Day       운동회 한 판: 종목 다섯(차례는 뒤섞음) 1점씩 + 이어달리기 2점 → 모두 7점이라 비기지 않음
 * ============================================================ */
(() => {
  'use strict';
  const FD = window.FD = window.FD || {};
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, STEP = 1 / 120;

  // ---------- 모든 종목의 바탕 ----------
  class Play {
    constructor(o = {}) {
      this.human = o.human || [true, true]; this.level = o.level || [1, 1]; this.help = o.help || [false, false]; this.rnd = o.rnd || Math.random; this.t = 0; this.left = 0; this.ph = 'ready'; this.wait = o.ready === undefined ? 3 : o.ready; this.ev = []; this.over = null; this.spare = null; this.bot = [{}, {}]; this.count = 9;
    }
    say(k, o) { this.ev.push(Object.assign({ k, t: this.t }, o)); }
    gauss() { if (this.spare !== null) { const v = this.spare; this.spare = null; return v; } let a, b, s; do { a = this.rnd() * 2 - 1; b = this.rnd() * 2 - 1; s = a * a + b * b; } while (s >= 1 || s === 0); s = Math.sqrt(-2 * Math.log(s) / s); this.spare = b * s; return a * s; }
    pick(list, p) { return list[clamp(this.level[p] | 0, 0, list.length - 1)]; }   // 컴퓨터 실력에 맞는 값
    step(dt) { this.left += clamp(dt, 0, 0.25); while (this.left >= STEP) { this.left -= STEP; this.tick(STEP); } }
    tick(dt) {
      if (this.ph === 'ready') { this.wait -= dt; const n = Math.ceil(this.wait); if (n < this.count && n > 0) { this.count = n; this.say('count', { n }); } this.warm(dt); if (this.wait > 0) return; this.ph = 'play'; this.t = -this.wait; this.wait = 0; this.say('go'); this.start(); return; }
      this.t += dt; if (this.ph === 'play') for (const p of [0, 1]) if (!this.human[p]) this.cpu(p, dt); this.run(dt);
    }
    warm() {} start() {} cpu() {} run() {} input() {} result() { return 0; }
    best2(...pairs) { for (const [a, b] of pairs) if (a !== b) return a > b ? 0 : 1; return this.rnd() < 0.5 ? 0 : 1; }   // 큰 쪽이 이김. 앞의 것이 같으면 다음 것으로, 다 같으면 아무나 (둘 다 가만히 있어도 끝은 나게)
    end(win, why, o) { if (this.over) return; this.over = Object.assign({ win, why }, o); this.endT = this.t; this.ph = 'over'; this.say('over', this.over); }
  }

  // ---------- 발 구르기: 조이콘을 흔든 수와 버튼을 번갈아 누른 수를 같은 '힘'으로 (편하게 할 때 둘 다 2쯤) ----------
  //  조이콘은 팔을 한 번 휘두르는 데 0.2초쯤, 손가락은 0.12초쯤. 아무리 빨라도 끝에서는 거의 안 늘어나서 두드리기 대결이 되지 않음
  const FEET = { tau: 0.45, joy: 2.3, key: 3.9, max: 4, soft: 1.3 };
  const feet = () => ({ eff: 0, side: 0, steps: 0, foot: 1 });
  function stamp(f, v, help) {   // 한 걸음. 같은 쪽을 두 번 누른 것은 안 셈
    const joy = v && v.joy, side = v && v.side; if (!joy) { if (side && side === f.side) return false; f.side = side || 0; } f.steps++; f.foot = -f.foot; f.eff = Math.min(FEET.max, f.eff + (help ? 1.5 : 1) / (FEET.tau * (joy ? FEET.joy : FEET.key))); return true;
  }
  const rest = (f, dt) => { f.eff *= Math.exp(-dt / FEET.tau); }, pace = f => 1 - Math.exp(-f.eff * FEET.soft);
  function jog(play, p, f, dt, want) {   // 컴퓨터의 발: 힘이 want가 되게 두드림 (조금씩 들쭉날쭉)
    const b = play.bot[p]; if (b.next === undefined) { b.next = 0.12 + play.rnd() * 0.15; b.mood = 0; b.form = clamp(1 + play.gauss() * 0.17, 0.6, 1.5); } b.mood += (play.gauss() * 0.9 - b.mood) * dt * 0.8; b.next -= dt; if (b.next > 0) return; play.input(p, 'step', { side: f.side > 0 ? -1 : 1 }, 0); b.next = 1 / (FEET.key * Math.max(0.4, want * b.form * (1 + 0.12 * b.mood))) * (0.9 + 0.2 * play.rnd());
  }

  // ============================================================
  // 장애물 달리기: 80m · 허들 넷
  // ============================================================
  const DASH = { len: 80, hurdles: [17, 32, 47, 62], v: 8.3, jump: 0.58, high: 0.9, need: 0.34, lift: 0.55, limit: 45 };
  class Dash extends Play {
    constructor(o) { super(o); this.r = [0, 1].map(() => Object.assign(feet(), { x: 0, v: 0, air: 0, h: 0, trip: 0, next: 0, done: 0, hits: 0, clean: 0, down: DASH.hurdles.map(() => false), fast: false })); this.first = -1; }
    input(p, k, v, late = 0) {
      const r = this.r[p]; if (r.done || this.ph === 'over') return; if (k === 'step') { if (this.ph === 'ready') return; if (stamp(r, v, this.help[p])) { if (!r.fast && this.t - late < 0.32 && r.steps === 1) { r.fast = true; r.v += 2.2; this.say('rocket', { p }); } this.say('foot', { p, foot: r.foot, air: r.air > 0 }); } }
      else if (k === 'jump' && this.ph === 'play' && r.air <= 0 && r.trip <= 0) { r.air = Math.max(0.02, DASH.jump - late * 0.5); this.say('hop', { p }); }
    }
    warm(dt) { for (const r of this.r) rest(r, dt); }
    cpu(p, dt) {
      const r = this.r[p], b = this.bot[p]; if (r.done) return; jog(this, p, r, dt, this.pick([1.1, 1.65, 2.3], p)); const h = DASH.hurdles[r.next]; if (h === undefined) return; if (b.at !== r.next) { b.at = r.next; b.err = this.gauss() * this.pick([0.15, 0.1, 0.055], p); }
      if (r.air <= 0 && r.trip <= 0 && h - r.x <= r.v * (DASH.jump * 0.5 + b.err)) { if (b.did !== r.next) { b.did = r.next; this.input(p, 'jump'); } }
    }
    run(dt) {
      for (const p of [0, 1]) {
        const r = this.r[p], was = r.x; rest(r, dt); if (r.trip > 0) r.trip -= dt; if (r.air > 0) { r.air -= dt; const s = clamp(1 - r.air / DASH.jump, 0, 1); r.h = 4 * DASH.high * s * (1 - s); if (r.air <= 0) { r.air = r.h = 0; this.say('land', { p }); } }
        if (r.done) { r.v = Math.max(0, r.v - 7 * dt); r.x += r.v * dt; continue; } const top = DASH.v * pace(r) * (r.trip > 0 ? 0.45 : 1); if (r.air <= 0) r.v += (top - r.v) * (1 - Math.exp(-dt * (top > r.v ? 1.9 : 3.2))); r.x += r.v * dt;
        const h = DASH.hurdles[r.next];
        if (h !== undefined && this.help[p] && this.ph === 'play' && r.air <= 0 && r.trip <= 0 && h - r.x < r.v * DASH.jump * 0.5 && h > r.x) this.input(p, 'jump');
        if (this.help[p]) { const d = Math.min(Math.abs(r.x - (h === undefined ? 999 : h)), Math.abs(r.x - (DASH.hurdles[r.next - 1] || -9))) / 1.1; r.h = Math.max(r.air > 0 ? r.h : 0, DASH.lift * (1 - d * d)); }   // 스스로 너무 일찍 · 늦게 뛰었어도 허들 위에서는 발이 들림
        if (h !== undefined && r.x >= h && was < h) { const i = r.next++; if (r.h > DASH.need) { const s = 1 - r.air / DASH.jump, neat = Math.abs(s - 0.5) < 0.14; r.clean += neat ? 1 : 0; if (neat) r.v += 0.5; this.say('clear', { p, i, neat }); } else { r.v *= 0.35; r.eff *= 0.4; r.trip = this.help[p] ? 0.3 : 0.5; r.hits++; r.down[i] = true; this.say('trip', { p, i }); } }
        if (r.x >= DASH.len) { r.done = this.t - (r.x - DASH.len) / Math.max(1, r.v); this.say('finish', { p, time: r.done }); }
      }
      const [a, b] = this.r; if (this.ph !== 'play') return; if (this.first < 0 && (a.done || b.done)) { this.first = a.done && b.done ? (a.done <= b.done ? 0 : 1) : a.done ? 0 : 1; this.firstAt = this.t; }
      if (this.first >= 0 && (a.done && b.done || this.t - this.firstAt > 3.5)) this.end(this.first, 'line', { close: a.done && b.done ? Math.abs(a.done - b.done) : null }); else if (this.t > DASH.limit) this.end(this.best2([a.x, b.x]), 'time');
    }
    result(p) { return this.r[p].done || 0; }
  }

  // ============================================================
  // 줄다리기: "영~차!" 박자에 맞춰 당기기. 3m 끌어 오면 이김
  // ============================================================
  const TUG = { win: 3, limit: 34, slow: 1.3, quick: 0.74, pull: 0.68, close: 0.24, good: [[0.07, 1], [0.14, 0.78], [0.22, 0.48]] };
  class Tug extends Play {
    constructor(o) { super(o); this.d = 0; this.goal = 0; this.n = 0; this.T = TUG.slow; this.at = this.T; this.was = 0; this.big = false; this.q = [[], []]; this.combo = [0, 0]; this.best = [0, 0]; this.sum = [0, 0]; this.lean = [0, 0]; this.beats = []; this.next = []; this.made = 0; }
    start() { this.beats = [{ at: this.at, from: this.at - TUG.slow, big: false, q: [null, null], slip: [0, 0] }]; this.more(); }
    more() { while (this.next.length < 3) { const last = this.next[this.next.length - 1] || this.beats[this.beats.length - 1], n = ++this.made, big = n % 8 === 7; this.next.push({ at: last.at + this.gap(n) + (big ? 0.3 : 0), from: last.at, big, q: [null, null], slip: [0, 0] }); } }   // 다가오는 박자 셋
    gap(n) { return lerp(TUG.slow, TUG.quick, clamp(n / 24, 0, 1)); }
    grade(e, p) { const w = this.help[p] ? 1.5 : 1; for (let i = 0; i < 3; i++) if (Math.abs(e) <= TUG.good[i][0] * w) return i; return 3; }
    input(p, k, v, late = 0) {
      if (k !== 'pull' || this.ph !== 'play') return; const t = this.t - late; let best = null; for (const b of this.beats) if (!best || Math.abs(t - b.at) < Math.abs(t - best.at)) best = b; if (!best) return; const g = this.grade(t - best.at, p);
      if (g > 2 || best.q[p] !== null) { if (g > 2 || t - best.q[p].t > 0.16) { best.slip[p]++; this.say('slip', { p, late: t > best.at }); } return; } best.q[p] = { g, e: t - best.at, t }; this.say('pull', { p, g, big: best.big, e: t - best.at });
    }
    cpu(p) { for (const b of this.beats) { if (!b.plan) b.plan = [undefined, undefined]; if (b.plan[p] === undefined) b.plan[p] = this.rnd() < this.pick([0.18, 0.07, 0.02], p) ? null : b.at + this.gauss() * this.pick([0.135, 0.092, 0.056], p); if (b.plan[p] !== null && this.t >= b.plan[p]) { b.plan[p] = null; this.input(p, 'pull', 1); } } }
    run(dt) {
      this.d += (this.goal - this.d) * (1 - Math.exp(-dt * 8)); if (this.ph !== 'play') { if (this.over) this.goal += (this.over.win ? 1 : -1) * dt * Math.max(0, 1.6 - (this.t - this.endT) * 1.2); return; }
      const b = this.beats[0]; if (this.beats.length < 2 && this.t >= b.at) {   // 박자가 됨 → 다음 박자를 미리 정해 둠
        const c = this.next.shift(); this.n++; this.big = c.big; this.T = c.at - c.from; this.beats.push(c); this.more(); this.say('beat', { big: b.big, n: this.n, T: this.T, next: c.big });
      }
      if (this.t < b.at + TUG.close + 0.1) return; const f = [0, 1].map(p => { const q = b.q[p]; if (q) { this.combo[p] = q.g < 2 ? this.combo[p] + 1 : 0; this.best[p] = Math.max(this.best[p], this.combo[p]); } else this.combo[p] = 0; const v = (q ? TUG.good[q.g][1] : 0) * (1 + 0.05 * Math.min(6, this.combo[p])) * (b.big ? 2 : 1) - 0.2 * Math.min(3, b.slip[p]); this.sum[p] += v; return v; });
      this.beats.shift(); this.goal += (f[1] - f[0]) * TUG.pull; this.say('heave', { f, d: this.goal, big: b.big });
      if (Math.abs(this.goal) >= TUG.win) this.end(this.goal < 0 ? 0 : 1, 'pull'); else if (this.t > TUG.limit && Math.abs(this.goal) > 0.03 || this.t > TUG.limit + 8) this.end(this.best2([Math.max(0, -this.goal), Math.max(0, this.goal)], this.sum), 'time');
    }
    // 지금 박자까지 얼마나 (0 = 방금 지남 → 1 = 지금 당길 때)
    beatK() { const b = this.beats[this.beats.length - 1]; return b ? clamp((this.t - b.from) / (b.at - b.from), 0, 1) : 0; }
    result(p) { return this.over && this.over.win === p && this.over.why === 'pull' ? this.t : 0; }
  }

  // ============================================================
  // 박 터뜨리기: 흔들리는 박에 콩주머니 던지기
  // ============================================================
  const GOURD = { hp: 22, limit: 45, amp: 1.5, per: [2.9, 2.5, 2.1], fly: [0.66, 0.5], cool: 0.5, slow: 0.45, hit: 0.62, core: 0.26, wide: 1.3 };
  class Gourd extends Play {
    constructor(o) { super(o); this.g = [0, 1].map(() => ({ hp: GOURD.hp, ph: 0, x: 0, v: 0, cool: 0, shake: 0, throws: 0, hits: 0, cores: 0, combo: 0, best: 0, open: 0, near: 9 })); this.bags = []; this.golden = 0; this.friends = [0.6, 1.1]; }
    where(g, after) { const w = Math.PI * 2 / this.per(g); return GOURD.amp * Math.sin(g.ph + w * after); }   // after초 뒤 박이 있을 자리 (빠르기가 그대로면)
    per(g) { return GOURD.per[g.hp > GOURD.hp * 0.66 ? 0 : g.hp > GOURD.hp * 0.33 ? 1 : 2]; }   // 많이 맞을수록 빨리 흔들림 (앞선 쪽이 더 어려움)
    input(p, k, v, late = 0) {
      if (k !== 'throw' || this.ph !== 'play') return; const g = this.g[p]; if (g.cool > late || g.hp <= 0) { if (g.cool < 0.25) g.want = v || {}; return; } const pow = clamp(v && v.pow !== undefined ? v.pow : 0.6, 0, 1), fly = lerp(GOURD.fly[0], GOURD.fly[1], pow), aim = clamp((v && v.aim) || 0, -1, 1) * GOURD.wide; g.want = null;
      g.throws++; g.cool = GOURD.cool; this.bags.push({ p, t: Math.min(late, fly - 0.05), fly, aim, pow, id: g.throws }); this.say('throw', { p, fly, aim, pow });
    }
    cpu(p) {
      const g = this.g[p], b = this.bot[p]; if (g.cool > 0) { b.wait = null; return; } if (b.wait === null || b.wait === undefined) { b.wait = this.t + 0.05 + this.rnd() * this.pick([0.55, 0.3, 0.1], p); b.err = this.gauss() * this.pick([0.2, 0.13, 0.075], p); } if (this.t < b.wait) return;
      const fly = lerp(GOURD.fly[0], GOURD.fly[1], 0.6), x = this.where(g, fly + b.err); if (Math.abs(x) < 0.12 || this.t - b.wait > 1.6) { this.input(p, 'throw', { pow: 0.6 }); }
    }
    run(dt) {
      for (const p of [0, 1]) { const g = this.g[p], x = g.x; g.ph += Math.PI * 2 / this.per(g) * dt; g.x = GOURD.amp * Math.sin(g.ph); g.v = (g.x - x) / dt; g.cool = Math.max(0, g.cool - dt); g.shake = Math.max(0, g.shake - dt * 3); if (g.open) g.open += dt; if (g.want && g.cool <= 0 && this.ph === 'play') { const w = g.want; g.want = null; this.input(p, 'throw', w); } }
      for (let i = this.bags.length - 1; i >= 0; i--) {
        const b = this.bags[i]; b.t += dt; if (b.t < b.fly) continue; this.bags.splice(i, 1); const g = this.g[b.p], d = g.x - b.aim, wide = this.help[b.p] ? 1.35 : 1, a = Math.abs(d); if (this.ph !== 'play') continue; if (this.golden) g.near = Math.min(g.near, a);
        if (a <= GOURD.hit * wide) { const core = a <= GOURD.core * wide, n = core ? 2 : 1; g.hits++; g.combo++; g.best = Math.max(g.best, g.combo); if (core) g.cores++; const was = this.per(g); g.hp = Math.max(0, g.hp - n); g.shake = 1; this.say('hit', { p: b.p, core, d, hp: g.hp, crack: was !== this.per(g), combo: g.combo }); if (g.hp <= 0) { g.open = 0.001; this.say('burst', { p: b.p }); this.end(b.p, 'burst'); } }
        else { g.combo = 0; g.cool = Math.max(g.cool, GOURD.slow); this.say('miss', { p: b.p, d, near: a < GOURD.hit * wide + 0.25 }); }
      }
      if (this.ph === 'play' && this.t >= GOURD.limit) { const [a, b] = this.g; if (a.hp !== b.hp) this.end(a.hp < b.hp ? 0 : 1, 'time'); else if (!this.golden) { this.golden = this.t; this.say('golden'); } else if (this.t - this.golden > 14) this.end(this.best2([-a.near, -b.near], [a.cores, b.cores]), 'near'); }
    }
    result(p) { return this.over && this.over.win === p && this.over.why === 'burst' ? this.t : 0; }
  }

  // ============================================================
  // 긴 줄넘기: 줄이 발밑을 지날 때 떠 있기. 하트 셋
  // ============================================================
  const ROPE = { slow: 1.28, quick: 0.6, last: 0.47, air: 0.44, high: 0.5, hearts: 3, rest: 1.9, early: 0.405, late: 0.05, judge: 0.13, limit: 70 };   // limit 이만큼 하고도 안 끝나면: 하트가 많은 쪽이 이기고, 같으면 마지막 승부 (하트 하나씩, 줄이 끝없이 빨라짐)
  class Rope extends Play {
    constructor(o) { super(o); this.j = [0, 1].map(() => ({ hearts: ROPE.hearts, air: 0, h: 0, tired: 0, jumps: [], ok: 0, trips: 0, down: 0, off: 0 })); this.i = 0; this.pace = 0; this.last = 0; this.again = false; this.at = 0; this.from = 0; this.stop = 0; this.passed = 0; this.best = 0; this.plan = []; this.waiting = null; }
    start() { this.from = this.t - ROPE.slow * 0.2; this.at = this.t + ROPE.slow * 1.05; }
    gap() {   // 다음 한 바퀴의 길이: 점점 빨라지다가 가끔 한 번 느리게 · 두 번 빠르게
      if (this.last) return Math.max(0.3, ROPE.quick - this.last++ * 0.012);
      const i = this.pace, base = i > 36 ? Math.max(ROPE.last, ROPE.quick - (i - 36) * 0.01) : ROPE.quick + (ROPE.slow - ROPE.quick) * Math.exp(-i / 11); if (this.plan.length) return Math.max(ROPE.last, base * this.plan.shift()); if (i > 7 && this.rnd() < 0.14) { const slow = this.rnd() < 0.55; this.say('trick', { slow }); if (slow) return base * 1.55; this.plan = [0.74, 1.15]; return Math.max(ROPE.last, base * 0.74); } return base;
    }
    input(p, k, v, late = 0) { const j = this.j[p]; if (k !== 'jump' || this.ph !== 'play' || j.down > 0 || j.hearts <= 0) return; if (j.air > 0 || j.tired > late) { j.want = Math.max(0, j.air) + Math.max(0, j.tired) < 0.13; return; } j.want = false; j.air = Math.max(0.02, ROPE.air - late); j.jumps.push(this.t - late); if (j.jumps.length > 4) j.jumps.shift(); this.say('hop', { p }); }
    cpu(p) { const b = this.bot[p], j = this.j[p]; if (this.stop > 0 || j.hearts <= 0) return; if (b.at !== this.at) { b.at = this.at; const T = this.at - this.from, bad = this.pick([0.05, 0.02, 0.009], p) * (1 + (ROPE.slow / T - 1) * 1.8); b.when = this.at - 0.2 + this.gauss() * 0.045 + (this.rnd() < bad ? (this.rnd() < 0.5 ? 0.34 : -0.3) : 0); } if (b.when !== null && this.t >= b.when) { b.when = null; this.input(p, 'jump'); } }
    run(dt) {
      for (const p of [0, 1]) { const j = this.j[p]; if (j.down > 0) j.down -= dt; if (j.tired > 0) j.tired -= dt; if (j.want && j.air <= 0 && j.tired <= 0) this.input(p, 'jump'); if (j.air > 0) { j.air -= dt; const s = clamp(1 - j.air / ROPE.air, 0, 1); j.h = 4 * ROPE.high * s * (1 - s); if (j.air <= 0) { j.air = j.h = 0; j.tired = clamp(this.at - this.from - 0.52, 0.03, 0.35); this.say('land', { p }); } } }   // 내려앉아 숨 고르기: 쉬지 않고 뛰기만 해서는 못 넘음
      if (this.ph !== 'play') return; if (this.stop > 0) { this.stop -= dt; if (this.stop <= 0) { this.stop = 0; this.pace = Math.max(0, this.pace - 4); this.plan = []; this.from = this.t; this.at = this.t + ROPE.slow; this.waiting = null; this.say('turn'); } return; }
      if (!this.waiting && this.t >= this.at) { this.waiting = this.at; const T = this.gap(); this.pace++; this.i++; this.from = this.at; this.at += T; this.say('swish', { T }); }
      if (this.waiting === null || this.t < this.waiting + ROPE.judge) return; const when = this.waiting, bad = []; this.waiting = null;
      for (const p of [0, 1]) { const j = this.j[p]; if (j.hearts <= 0) continue; const e = this.help[p] ? 0.05 : 0, jump = j.jumps.find(s => s >= when - ROPE.early - e && s <= when + ROPE.late + e); if (jump !== undefined) { j.ok++; j.off += (Math.abs(jump - when + 0.18) - j.off) * 0.2; } else { bad.push(p); j.hearts--; j.trips++; j.down = 0.9; j.air = j.h = 0; j.jumps.length = 0; } }
      if (!bad.length) { this.passed++; this.best = Math.max(this.best, this.passed); this.say('over1', { n: this.passed }); if (!this.last && this.t > ROPE.limit) { const [a, b] = this.j; if (a.hearts !== b.hearts) { this.end(a.hearts > b.hearts ? 0 : 1, 'time'); return; } a.hearts = b.hearts = 1; this.last = 1; this.plan = []; this.say('last'); } return; }
      const n = this.passed; this.passed = 0; this.say('caught', { who: bad, n }); this.stop = ROPE.rest; const [a, b] = this.j; if (a.hearts > 0 && b.hearts > 0) return; if (a.hearts <= 0 && b.hearts <= 0) { if (this.last || this.again) { this.end(this.last ? this.best2([-a.off, -b.off]) : this.best2([a.ok, b.ok], [-a.off, -b.off]), 'neat'); return; } this.again = true; a.hearts = b.hearts = 1; this.say('again'); return; } this.end(a.hearts > 0 ? 0 : 1, 'out');
    }
    // 줄이 도는 각도 (0 = 발밑, 0.5 = 머리 위)
    turn() { if (this.stop > 0) return 0; if (this.ph === 'ready') return 0.18 + 0.05 * Math.sin(this.wait * 5); return clamp((this.t - this.from) / Math.max(0.1, this.at - this.from), 0, 1) % 1; }
    result() { return this.best; }
  }

  // ============================================================
  // 숟가락 달리기: 공을 숟가락에 얹고 떨어뜨리지 않게
  // ============================================================
  const SPOON = { len: 46, walk: 2.4, run: 4.6, pull: 7.2, drag: 1.7, bowl: 3.1, pick: 1.7, limit: 60 };
  class Spoon extends Play {
    constructor(o) { super(o); this.s = [0, 1].map(() => ({ x: 0, v: 0, b: [0, 0], w: [0, 0], u: [0, 0], n: [0, 0], hurry: false, pick: 0, bend: SPOON.pick, drops: 0, done: 0, risk: false, ph: 0, saves: 0 })); this.first = -1; }
    input(p, k, v) { const s = this.s[p]; if (k === 'tilt') { s.u[0] = clamp(v[0], -1.6, 1.6); s.u[1] = clamp(v[1], -1.6, 1.6); } else if (k === 'hurry') s.hurry = !!v; }
    cpu(p, dt) {   // 늦게 보고 바로잡음. 공이 가운데 있을 때만 서두름
      const s = this.s[p], b = this.bot[p]; if (!b.see) Object.assign(b, { see: [], e: [0, 0] }); b.see.push([s.b[0], s.b[1], s.w[0], s.w[1]]); const n = Math.round(this.pick([0.26, 0.2, 0.14], p) / dt), o = b.see.length > n ? b.see.shift() : b.see[0], r = Math.hypot(o[0], o[1]); for (const i of [0, 1]) b.e[i] += (this.gauss() * this.pick([5, 3.6, 2.4], p) - b.e[i]) * dt * 5;
      const k = this.pick([0.3, 0.46, 0.62], p); this.input(p, 'tilt', [0, 1].map(i => -k * (o[i] * 0.75 + o[i + 2] * 0.42) + b.e[i] * 0.09)); if (b.go === undefined) b.go = true; if (r > this.pick([0.3, 0.42, 0.56], p)) b.go = false; else if (r < this.pick([0.09, 0.16, 0.32], p)) b.go = true; this.input(p, 'hurry', b.go);
    }
    run(dt) {
      for (const p of [0, 1]) {
        const s = this.s[p], was = s.v; if (s.done || this.ph !== 'play') { s.v = Math.max(0, s.v - 6 * dt); s.x += s.v * dt; for (const i of [0, 1]) { s.w[i] += (-SPOON.bowl * 2 * s.b[i] - 4 * s.w[i]) * dt; s.b[i] += s.w[i] * dt; } continue; }
        if (s.pick > 0) { s.pick -= dt; s.v = Math.max(0, s.v - 14 * dt); s.x += s.v * dt; if (s.pick <= 0) { s.pick = 0; s.b = [0, 0]; s.w = [0, 0]; this.say('picked', { p }); } continue; }
        const top = s.hurry ? SPOON.run : SPOON.walk; s.v += clamp(top - s.v, -7 * dt, 4.2 * dt); s.x += s.v * dt; s.ph += s.v * dt * 2.5; const rough = 0.05 + 0.078 * Math.pow(Math.max(0, s.v - 1), 2), help = this.help[p]; for (const i of [0, 1]) s.n[i] += (this.gauss() * 3.4 - s.n[i]) * dt * 3.2;
        const jolt = [Math.sin(s.ph) * rough * 1.1 + s.n[0] * rough * 1.5, Math.sin(s.ph * 2) * rough * 0.7 + s.n[1] * rough * 1.1 - (s.v - was) / dt * 0.045]; for (const i of [0, 1]) { s.w[i] += (SPOON.pull * (s.u[i] + jolt[i] * (help ? 0.55 : 1)) - SPOON.drag * s.w[i] - SPOON.bowl * (help ? 1.7 : 1) * s.b[i]) * dt; s.b[i] += s.w[i] * dt; }
        const r = Math.hypot(s.b[0], s.b[1]); if (r > 0.82) s.risk = true; else if (s.risk && r < 0.45) { s.risk = false; s.saves++; this.say('save', { p }); }
        if (r > 1) { s.risk = false; s.drops++; s.pick = s.bend = help ? 1 : SPOON.pick; this.say('drop', { p, dir: [s.b[0] / r, s.b[1] / r] }); }
        if (s.x >= SPOON.len) { s.done = this.t - (s.x - SPOON.len) / Math.max(1, s.v); this.say('finish', { p, time: s.done, drops: s.drops }); }
      }
      if (this.ph !== 'play') return; const [a, b] = this.s; if (this.first < 0 && (a.done || b.done)) { this.first = a.done && b.done ? (a.done <= b.done ? 0 : 1) : a.done ? 0 : 1; this.firstAt = this.t; }
      if (this.first >= 0 && (a.done && b.done || this.t - this.firstAt > 3)) this.end(this.first, 'line'); else if (this.t > SPOON.limit) this.end(this.best2([a.x, b.x]), 'time');
    }
    result(p) { return this.s[p].done || 0; }
  }

  // ============================================================
  // 이어달리기: 넷이서 한 바퀴. 바통은 손이 닿을 만큼 가까울 때 건네기
  // ============================================================
  const RELAY = { leg: 40, legs: 4, v: 8.3, zone: 6, best: 1.1, limit: 80 };
  class Relay extends Play {
    constructor(o) { super(o); this.r = [0, 1].map(() => Object.assign(feet(), { x: 0, v: 0, leg: 0, done: 0, hold: 0, passes: [], gave: -1, neat: 0, told: false })); this.first = -1; this.lead = -1; }
    input(p, k, v, late = 0) {
      const r = this.r[p]; if (r.done || this.ph !== 'play') return; if (k === 'step') { if (stamp(r, v, this.help[p])) this.say('foot', { p, foot: r.foot }); return; }
      if (k !== 'pass' && k !== 'jump') return; if (r.leg >= RELAY.legs - 1 || r.gave >= 0) return; const d = (r.leg + 1) * RELAY.leg - r.x + r.v * late; if (d > RELAY.zone) return; const e = Math.abs(d - RELAY.best) / (this.help[p] ? 1.6 : 1), g = e < 0.55 ? 0 : e < 1.35 ? 1 : e < 2.7 ? 2 : 3; r.gave = g; this.say('reach', { p, g }); if (d <= 1) this.hand(p, g);   // 손을 뻗음 → 닿을 만큼 가까워지면 넘어감
    }
    hand(p, g) {   // 바통이 넘어감: 0 딱 맞음 · 1 좋음 · 2 조금 어긋남 · 3 많이 이르거나 못 건네서 다음 친구가 돌아봄
      const r = this.r[p]; r.passes.push(g); if (g === 0) r.neat++; r.v = r.v * [1.08, 0.82, 0.55, 0.28][g]; r.hold = [0, 0, 0.12, 0.42][g]; r.leg++; r.gave = -1; r.told = false; this.say('hand', { p, g, leg: r.leg });
    }
    cpu(p, dt) { const r = this.r[p], b = this.bot[p]; if (r.done) return; jog(this, p, r, dt, this.pick([1.1, 1.65, 2.3], p)); if (r.leg >= RELAY.legs - 1) return; if (b.leg !== r.leg) { b.leg = r.leg; b.miss = this.gauss() * this.pick([1.9, 1.15, 0.6], p); } if ((r.leg + 1) * RELAY.leg - r.x <= RELAY.best + b.miss) this.input(p, 'pass'); }
    run(dt) {
      for (const p of [0, 1]) {
        const r = this.r[p]; rest(r, dt); if (r.done) { r.v = Math.max(0, r.v - 6 * dt); r.x += r.v * dt; continue; } if (r.hold > 0) r.hold -= dt; const top = RELAY.v * pace(r) * (r.hold > 0 ? 0.4 : 1); r.v += (top - r.v) * (1 - Math.exp(-dt * (top > r.v ? 1.9 : 3.2))); r.x += r.v * dt;
        const at = (r.leg + 1) * RELAY.leg; if (r.leg < RELAY.legs - 1) { if (!r.told && at - r.x < RELAY.zone) { r.told = true; this.say('zone', { p, leg: r.leg }); } if (r.gave >= 0 && at - r.x <= 1) this.hand(p, r.gave); else if (r.x >= at) this.hand(p, 3); }
        if (r.x >= RELAY.leg * RELAY.legs) { r.done = this.t - (r.x - RELAY.leg * RELAY.legs) / Math.max(1, r.v); this.say('finish', { p, time: r.done }); }
      }
      if (this.ph !== 'play') return; const [a, b] = this.r, l = Math.abs(a.x - b.x) < 0.4 ? this.lead : a.x > b.x ? 0 : 1; if (l !== this.lead) { if (this.lead >= 0) this.say('pass1', { p: l }); this.lead = l; }
      if (this.first < 0 && (a.done || b.done)) { this.first = a.done && b.done ? (a.done <= b.done ? 0 : 1) : a.done ? 0 : 1; this.firstAt = this.t; } if (this.first >= 0 && (a.done && b.done || this.t - this.firstAt > 3.5)) this.end(this.first, 'line'); else if (this.t > RELAY.limit) this.end(this.best2([a.x, b.x]), 'time');
    }
    result(p) { return this.r[p].done || 0; }
  }

  // ============================================================
  // 운동회 한 판
  // ============================================================
  const PLAYS = { dash: Dash, tug: Tug, gourd: Gourd, rope: Rope, spoon: Spoon, relay: Relay };
  class Day {
    constructor(o = {}) {   // only: 하나만 할 종목 · short: 세 종목만 1점씩 (놀자컵)
      const r = o.rnd || Math.random, list = ['dash', 'gourd', 'rope', 'spoon', 'tug']; for (let i = list.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [list[i], list[k]] = [list[k], list[i]]; }
      this.list = o.only ? [o.only] : o.short ? list.slice(0, 3) : [...list, 'relay']; this.i = 0; this.score = [0, 0]; this.log = [];
    }
    get id() { return this.list[this.i]; } get last() { return this.i === this.list.length - 1; } worth(i = this.i) { return this.list.length > 1 && this.list[i] === 'relay' ? 2 : 1; }
    add(win, info) { this.score[win] += this.worth(); this.log.push(Object.assign({ id: this.id, win, worth: this.worth() }, info)); }
    next() { if (this.last) return false; this.i++; return true; }
    get win() { return this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1; }
    // 남은 종목으로 아직 뒤집을 수 있나 (모두 7점이나 3점이라 딱 비기는 일은 없음)
    get open() { let rest = 0; for (let k = this.log.length; k < this.list.length; k++) rest += this.worth(k); return Math.abs(this.score[0] - this.score[1]) < rest; }
  }

  Object.assign(FD, { Play, Dash, Tug, Gourd, Rope, Spoon, Relay, Day, PLAYS, DASH, TUG, GOURD, ROPE, SPOON, RELAY, FEET, clamp, lerp });
})();
