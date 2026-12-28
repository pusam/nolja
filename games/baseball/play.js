/* ============================================================
 * 별밤 야구 — 맞은 공 하나가 끝날 때까지 (수비 아홉 · 주자들). 화면 없이 숫자만
 *
 *  공의 길(ball.js flight)을 미리 알고 있어서, 수비는 가장 먼저 닿는 사람이 그 자리로 뛰고 나머지는 베이스를 맡음
 *  주자는 '공보다 먼저 닿겠다' 싶을 때만 다음 베이스로 (저마다 배짱이 달라서 가끔 아슬아슬)
 *
 *  new BB.Play({ hit, runners: [{ id, base 1~3 }], batter: id, outs, skill 0~2, rnd })
 *    step(dt)     시간을 보냄 · done 끝났나 · t 지난 시간
 *    ball         { x, y, h, st: 'fly' 날아가거나 구름 · 'held' 누가 쥠 · 'thrown' 던져진 공 · 'over' 담장 너머, by 쥔 수비 번호 }
 *    men[9]       수비 { x, y, dir 보는 쪽, run 뛰는 빠르기 0~1, act: '' · 'catch' · 'throw', actT } — 0 투수 · 1 포수 · 2 1루 · 3 2루 · 4 유격 · 5 3루 · 6 좌 · 7 중 · 8 우
 *    legs[]       주자 { id, s 홈에서부터 온 거리, base 지금(마지막) 베이스, to 가는 베이스, out, home, x, y, dir, run }
 *    events       그동안 일어난 일 (화면과 소리가 꺼내 씀): { k: 'land' · 'wall' · 'hr' · 'pick' · 'catch' · 'drop' · 'throw' · 'out' · 'safe' · 'run', … }
 *    result       끝나면 { kind, text, outs, runs: [id…], bases: [1루, 2루, 3루의 id 또는 null], dist, rbi }
 * ============================================================ */
(() => {
  'use strict';
  const BB = window.BB = window.BB || {}, { PARK, BASES, ball: BL } = BB, { clamp, STEP } = BL, L = PARK.base;
  const POST = [[0, 11.1], [0, -1.15], [11.8, 15.6], [6.2, 22.6], [-6.2, 22.6], [-11.8, 15.2], [-23, 43], [0, 50], [23, 43]];
  // 수비 실력: 뛰는 빠르기(내야 · 외야) · 알아채는 시간 · 손 닿는 데 · 뛰어 닿는 높이 · 던지는 빠르기 · 고쳐 쥐는 시간 · 놓치는 때
  const SKILL = [
    { run: [4.2, 5.0], react: 0.46, reach: 0.85, high: 1.95, arm: 20, hold: 0.7, slip: 0.08 },
    { run: [4.7, 5.6], react: 0.38, reach: 0.95, high: 2.05, arm: 22.5, hold: 0.6, slip: 0.035 },
    { run: [5.0, 5.95], react: 0.33, reach: 0.98, high: 2.1, arm: 24, hold: 0.55, slip: 0.015 },
  ];
  const RUN = 5.85, START = 0.4;   // 주자 빠르기 · 치고 나서 뛰기 시작할 때까지
  const at = b => BASES[b % 4], dist = (a, b, c, d) => Math.hypot(a - c, b - d);
  // 홈에서부터 s m 온 자리 (베이스 사이는 조금 둥글게)
  function spot(s) { const k = clamp(s / L, 0, 4), i = Math.min(3, Math.floor(k)), f = k - i, a = at(i), b = at(i + 1), out = Math.sin(f * Math.PI) * 0.9, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return { x: a[0] + dx * f + dy / l * out, y: a[1] + dy * f - dx / l * out, dir: Math.atan2(dx, dy) }; }

  class Play {
    constructor(o) {
      this.hit = o.hit; this.outs0 = o.outs || 0; this.rnd = o.rnd || Math.random; this.K = SKILL[clamp(o.skill === undefined ? 1 : o.skill, 0, 2)]; this.t = 0; this.done = false; this.events = []; this.result = null; this.lead = 0; this.endAt = 0; this.madeOuts = []; this.runs = [];
      const p = this.hit.pos(0); this.ball = { x: p.x, y: p.y, h: p.h, st: 'fly', by: -1, from: null }; this.men = POST.map(([x, y], i) => ({ i, x, y, dir: Math.atan2(-x, -y), run: 0, act: '', actT: -9, tx: x, ty: y, wait: this.K.react * (0.9 + this.rnd() * 0.25), speed: this.K.run[i > 5 ? 1 : 0] * (0.97 + this.rnd() * 0.06) }));
      const man = (id, base, k) => ({ id, s: base * L, base, to: base, start: base, out: false, home: false, wait: k, nerve: 0.08 + this.rnd() * 0.42 - (this.rnd() < 0.12 ? 0.3 : 0), x: 0, y: 0, dir: 0, run: 0 });
      this.legs = [man(o.batter, 0, START), ...(o.runners || []).slice().sort((a, b) => b.base - a.base).map(r => man(r.id, r.base, 0.22))]; for (const r of this.legs) Object.assign(r, spot(r.s));
      this.plan(); this.send();
    }
    say(k, more) { this.events.push(Object.assign({ k, t: this.t }, more)); }
    // ---------- 누가 잡으러 가나 ----------
    reachAt(m) {   // 이 수비가 공을 처음 만질 수 있는 때
      const H = this.hit, P = H.P, R = this.K.reach, sp = m.speed; for (let i = Math.floor(m.wait / STEP); i < H.n; i++) { const h = P[i * 3 + 2]; if (h > this.K.high) continue; const need = m.wait + Math.max(0, dist(m.x, m.y, P[i * 3], P[i * 3 + 1]) - R) / sp; if (need <= i * STEP) return { i, t: i * STEP, x: P[i * 3], y: P[i * 3 + 1], h }; }
      const j = H.n - 1, x = P[j * 3], y = P[j * 3 + 1]; return { i: j, t: Math.max(j * STEP, m.wait + Math.max(0, dist(m.x, m.y, x, y) - R) / sp), x, y, h: 0.05 };
    }
    plan() {
      const H = this.hit; if (H.hr >= 0) { this.best = null; const a = Math.atan2(H.P[H.hr * 3], H.P[H.hr * 3 + 1]); for (const m of this.men.slice(6)) { const w = Math.abs(Math.atan2(m.x, m.y) - a) < 0.5; if (w) { const R = BL.fence(a) - 1.6; m.tx = Math.sin(a) * R; m.ty = Math.cos(a) * R; } } return; }
      const all = this.men.map(m => ({ m, r: this.reachAt(m) })).filter(q => q.m.i !== 1 || dist(q.r.x, q.r.y, 0, 0) < 7).sort((a, b) => a.r.t - b.r.t), b = this.best = { ...all[0].r, m: all[0].m, fly: H.land < 0 || all[0].r.i < H.land };
      b.slip = this.rnd() < this.K.slip * (b.fly ? 0.8 : 1.2); b.m.tx = b.x; b.m.ty = b.y; b.m.job = 'ball';
      const left = b.x < 0, me = b.m.i, cov = this.cover = [me === 1 ? 0 : 1, me === 2 ? 0 : 2, me === 3 ? 4 : me === 4 ? 3 : left ? 3 : 4, me === 5 ? (left ? 0 : 4) : 5]; if (me === 5) cov[3] = 0; if (cov[3] === cov[0]) cov[3] = cov[2] === 4 ? 3 : 4;   // 홈 · 1루 · 2루 · 3루를 맡은 사람
      cov.forEach((i, k) => { const m = this.men[i], p = at(k); if (m.job) return; m.job = 'base'; m.tx = p[0] * 0.985; m.ty = p[1] * 0.985 + (k ? 0 : 0.35); });
      for (const m of this.men) if (!m.job) { const k = m.i > 5 ? 0.45 : 0.25; m.tx = m.x + (b.x - m.x) * k; m.ty = m.y + (b.y - m.y) * k; }   // 나머지는 공 쪽으로 받쳐 줌
    }
    // ---------- 주자 ----------
    forced(r) { if (r.out || r.home || this.legs[0].out) return false; if (r.start === 0) return r.s < L; if (r.s >= (r.start + 1) * L - 0.01) return false; for (let b = 1; b < r.start; b++) if (!this.legs.some(q => q.start === b && !q.out)) return false; return true; }
    send() {
      const b = this.best, over = this.hit.hr >= 0; for (const r of this.legs) {
        if (over) { r.to = 4; continue; } if (r.start === 0) { r.to = 1; continue; }
        if (b.fly && this.outs0 < 2) { r.hold = true; continue; }   // 뜬공: 잡히는지 보고
        if (this.forced(r) || (b.fly && this.outs0 >= 2) || b.m.i > 5 && !b.fly) r.to = r.start + 1;
      }
      if (!over) for (const r of this.legs) if (r.to === r.base && !r.hold && r.start && this.can(r)) r.to = r.base + 1;
    }
    free(b, r) { return b >= 4 || !this.legs.some(q => q !== r && !q.out && !q.home && (q.to === b)); }   // 그 베이스로 가거나 서 있는 앞 주자가 없나
    ballTo(b) {   // 지금부터 공이 그 베이스에 닿기까지
      const p = at(b), B = this.ball, K = this.K; if (B.st === 'over') return 99; if (B.st === 'held') return Math.max(0, this.readyAt - this.t) + dist(B.x, B.y, p[0], p[1]) / K.arm; if (B.st === 'thrown') { const q = at(B.to); return Math.max(0, B.end - this.t) + (B.to === b % 4 ? 0 : K.hold * 0.8 + dist(q[0], q[1], p[0], p[1]) / K.arm); }
      const w = this.best; return Math.max(0, w.t - this.t) + (w.slip ? 0.9 : 0) * (this.t > w.t ? 1 : 0) + K.hold + dist(w.x, w.y, p[0], p[1]) / K.arm;
    }
    can(r, extra = 0) { const n = r.base + 1; return n <= 4 && this.free(n, r) && (n * L - r.s) / RUN + r.wait + r.nerve + extra < this.ballTo(n); }
    runners(dt) {
      for (const r of this.legs) {
        if (r.out || r.home) { r.run = Math.max(0, r.run - dt * 3); if (r.out && r.run > 0) { const q = spot(r.s); r.x += Math.sin(q.dir) * dt * 2 * r.run; r.y += Math.cos(q.dir) * dt * 2 * r.run; } continue; }
        if (r.wait > 0) { r.wait -= dt; continue; }
        const goal = r.to * L; if (r.s < goal) { r.s = Math.min(goal, r.s + RUN * dt * (this.hit.hr >= 0 ? 1.05 : 1)); r.run = Math.min(1, r.run + dt * 5); }
        if (r.s >= goal && r.to > r.base) {
          r.base = r.to; if (r.base === 4) { r.home = true; this.runs.push({ id: r.id, t: this.t }); this.say('run', { id: r.id }); continue; }
          if (this.can(r)) r.to = r.base + 1; else { r.run = 0; const late = this.ball.st === 'thrown' && this.ball.to === r.base % 4 && this.ball.end - this.t < 0.3; if (late) this.say('safe', { base: r.base, id: r.id }); }
        } else if (r.s >= goal) { r.run = Math.max(0, r.run - dt * 6); if (!r.hold && this.ball.st !== 'thrown' && this.can(r, 0.25)) r.to = r.base + 1; }
        Object.assign(r, spot(r.s)); if (r.run === 0) r.dir = Math.atan2(-r.x, 9 - r.y);
      }
    }
    putOut(r, how, base) {
      if (r.out || r.home) return; r.out = true; this.madeOuts.push({ id: r.id, t: this.t, how, base, force: how === 'fly' || this.wasForced === r }); this.say('out', { id: r.id, how, base, n: this.outs0 + this.madeOuts.length }); if (this.outs0 + this.madeOuts.length >= 3) this.endAt = this.t + 0.7;
    }
    // ---------- 수비 ----------
    fielders(dt) {
      for (const m of this.men) {
        if (this.t < m.wait) continue; const dx = m.tx - m.x, dy = m.ty - m.y, d = Math.hypot(dx, dy); if (d > 0.08) { const st = Math.min(d, m.speed * dt * (m.job ? 1 : 0.6)); m.x += dx / d * st; m.y += dy / d * st; m.run = Math.min(1, m.run + dt * 6); m.dir = Math.atan2(dx, dy); }
        else { m.run = Math.max(0, m.run - dt * 7); if (this.t - m.actT > 0.5) m.dir = Math.atan2(this.ball.x - m.x, this.ball.y - m.y); }
      }
    }
    take(m, rest) { const B = this.ball; B.st = 'held'; B.by = m.i; B.x = m.x; B.y = m.y; B.h = 1; m.act = 'catch'; m.actT = this.t; this.readyAt = this.t + this.K.hold * rest; this.asked = false; }
    decide() {
      const B = this.ball, m = this.men[B.by], K = this.K, outs = this.outs0 + this.madeOuts.length, list = []; this.asked = true;
      for (const r of this.legs) {
        if (r.out || r.home || r.s >= r.to * L - 0.01) continue; const b = r.to, p = at(b), d = dist(m.x, m.y, p[0], p[1]), c = this.cover[b % 4], cm = this.men[c], arrive = (b * L - r.s) / RUN + Math.max(0, r.wait), self = d < 3.2 || c === m.i, get = self ? Math.max(0, d - 0.5) / m.speed : Math.max(d / K.arm + 0.03, dist(cm.x, cm.y, cm.tx, cm.ty) / cm.speed), force = this.forced(r);
        list.push({ r, b, self, get, force, slack: arrive - get - (force ? 0 : 0.1) });
      }
      const sure = list.filter(q => q.slack > 0.03); let pick = null;
      if (sure.length) { const lead = sure.filter(q => q.slack > 0.14).sort((a, b) => b.b - a.b)[0], easy = sure.slice().sort((a, b) => b.slack - a.slack)[0]; pick = outs >= 2 ? easy : lead || easy; }
      if (!pick) { const go = list.filter(q => q.slack > -0.45 && !q.self).sort((a, b) => b.slack - a.slack)[0]; if (go) pick = go; }   // 늦을 것 같아도 아슬아슬하면 던져 봄
      if (pick) { if (pick.self) { const p = at(pick.b); m.tx = p[0]; m.ty = p[1]; this.step1 = pick; } else this.toss(m, pick.b); return; }
      if (m.i > 5 && !this.back) { this.back = true; const run = this.legs.filter(r => !r.out && !r.home).sort((a, b) => b.to - a.to)[0]; this.toss(m, run && run.to < 3 ? run.to + 1 : 2); }   // 외야에서는 앞 베이스로 돌려보냄
    }
    toss(m, b) {   // 베이스를 맡은 수비가 아직 뛰어가는 중이면 그 사람이 닿을 때에 맞춰 높이 띄움
      const p = at(b), B = this.ball, d = dist(m.x, m.y, p[0], p[1]), c = this.men[this.cover[b % 4]], fly = Math.max(d / this.K.arm + 0.03, Math.max(0, c.wait - this.t) + Math.max(0, dist(c.x, c.y, c.tx, c.ty) - 0.4) / c.speed); Object.assign(B, { st: 'thrown', by: -1, to: b % 4, x0: m.x, y0: m.y, start: this.t, end: this.t + fly, arc: Math.max(d * d * 0.0035, fly > d / this.K.arm + 0.1 ? fly * fly * 1.2 : 0) }); m.act = 'throw'; m.actT = this.t; m.dir = Math.atan2(p[0] - m.x, p[1] - m.y); this.say('throw', { by: m.i, base: b % 4 }); }
    judge(b) {   // 공이 베이스에 닿음: 그리로 오던 주자는 아웃
      let any = false; for (const r of this.legs) if (!r.out && !r.home && r.to % 4 === b && r.to > r.base && r.s < r.to * L - 0.01) { this.wasForced = this.forced(r) ? r : null; this.putOut(r, this.wasForced ? 'force' : 'tag', r.to); this.wasForced = null; any = true; } return any;
    }
    step(dt) {
      if (this.done) return; for (this.acc = (this.acc || 0) + dt; this.acc >= STEP && !this.done; this.acc -= STEP) this.tick(STEP);
    }
    tick(dt) {
      this.t += dt; const H = this.hit, B = this.ball, b = this.best, i = Math.min(H.n - 1, Math.round(this.t / STEP));
      if (B.st === 'fly') {
        B.x = H.P[i * 3]; B.y = H.P[i * 3 + 1]; B.h = H.P[i * 3 + 2]; if (i === H.land) this.say('land', { x: B.x, y: B.y }); if (i === H.wall) this.say('wall', { x: B.x, y: B.y, h: B.h }); if (i === H.hr) { this.say('hr', { x: B.x, y: B.y, h: B.h }); this.over = this.t; }
        if (b && this.t >= b.t - 0.001 && !this.loose) {
          if (b.slip) { b.slip = false; this.loose = this.t + 0.85; b.m.act = 'drop'; b.m.actT = this.t; this.missed = b.fly ? 'fly' : 'ball'; this.say('drop', { by: b.m.i, x: b.m.x, y: b.m.y }); if (b.fly) { b.fly = false; for (const r of this.legs) { r.hold = false; if (r.start && (this.forced(r) || this.can(r))) r.to = r.start + 1; } } Object.assign(B, { st: 'loose', x: b.m.x + 0.5, y: b.m.y + 0.4, h: 0.1 }); }
          else {
            this.take(b.m, 1); this.say(b.fly ? 'catch' : 'pick', { by: b.m.i, x: B.x, y: B.y, h: b.h });
            if (b.fly) { const air = H.la < 14 ? 'line' : 'fly'; this.air = air; this.putOut(this.legs[0], 'fly', 0); for (const r of this.legs) { if (!r.start || r.out) continue; r.hold = false; if (r.s > r.start * L + 0.5) { r.s = r.start * L; r.base = r.to = r.start; } r.to = r.base; r.wait = 0.12; } }
          }
        }
      } else if (B.st === 'loose') { if (this.t >= this.loose) { this.take(b.m, 1); this.say('pick', { by: b.m.i, x: B.x, y: B.y, h: 0.1 }); } }
      else if (B.st === 'held') {
        const m = this.men[B.by]; B.x = m.x; B.y = m.y; B.h = 1.05; if (this.step1) { const q = this.step1, p = at(q.b); if (dist(m.x, m.y, p[0], p[1]) < 0.55) { this.step1 = null; if (this.judge(q.b % 4)) this.say('step', { by: m.i, base: q.b % 4 }); this.readyAt = this.t + this.K.hold * 0.7; this.asked = false; } }
        else if (this.t >= this.readyAt && (!this.asked || this.t - this.askT > 0.2)) { this.askT = this.t; this.decide(); }
      } else if (B.st === 'thrown') {
        const u = clamp((this.t - B.start) / (B.end - B.start), 0, 1), p = at(B.to), m = this.men[this.cover[B.to]]; B.x = B.x0 + (p[0] - B.x0) * u; B.y = B.y0 + (p[1] - B.y0) * u; B.h = 1.35 - 0.35 * u + B.arc * 4 * u * (1 - u);
        if (u >= 1) { m.x = m.tx; m.y = m.ty; this.take(m, 0.8); this.say('pick', { by: m.i, x: B.x, y: B.y, h: 1, base: B.to }); this.judge(B.to); }
      }
      this.fielders(dt); this.runners(dt);
      if (H.hr >= 0) { if (!this.endAt && this.over && (this.legs.every(r => r.home) || this.t > this.over + 4.6)) this.endAt = this.t + 0.4; }
      else if (!this.endAt && (this.t > 20 || B.st === 'held' && !this.step1 && this.t > this.readyAt + 0.25 && this.legs.every(r => r.out || r.home || r.s >= r.to * L - 0.01))) this.endAt = this.t + 0.45;
      if (this.endAt && this.t >= this.endAt) this.finish();
    }
    finish() {   // 결과 셈: 셋째 아웃이 포스나 뜬공이면 그 사이 들어온 점수는 없음
      this.done = true; const H = this.hit, over = H.hr >= 0, all = this.madeOuts.slice(0, 3 - this.outs0), third = this.outs0 + all.length >= 3 ? all[all.length - 1] : null, runs = over ? this.legs.map(r => r.id).reverse() : this.runs.filter(q => !third || (!third.force && q.t < third.t)).map(q => q.id), bat = this.legs[0], bases = [null, null, null];
      if (!over && !third) for (const r of this.legs) if (!r.out && !r.home && r.base > 0) bases[Math.min(3, r.base) - 1] = r.id;
      const n = all.length, hitBase = bat.home ? 4 : bat.out ? 0 : bat.base; let kind, text;
      if (over) { kind = 'hr'; text = runs.length === 4 ? '만루 홈런!!' : runs.length > 1 ? `${runs.length}점 홈런!!` : '홈런!!'; }
      else if (n >= 2) { kind = 'dp'; text = n > 2 ? '삼중살!!' : '한 번에 투 아웃!'; }
      else if (n === 1 && bat.out && all[0].how === 'fly') { kind = 'fly'; text = runs.length ? '희생 뜬공! 1점!' : this.air === 'line' ? '직선타 아웃!' : '뜬공 아웃!'; }
      else if (n === 1 && bat.out && all[0].base === 1) { kind = 'ground'; text = '땅볼 아웃!'; }
      else if (n === 1) { kind = bat.out ? 'tagged' : 'choice'; text = bat.out ? '욕심내다 아웃!' : '앞 주자 아웃!'; }
      else if (this.missed) { kind = 'slip'; text = '놓쳤다! 세이프!'; }
      else { kind = ['', 'single', 'double', 'triple', 'inside'][hitBase] || 'single'; text = ['', '안타!', '2루타!', '3루타!', '그라운드 홈런!!'][hitBase] || '안타!'; }
      const clean = !over && this.best.m.i > 5 && !this.air && this.missed !== 'fly' && (bat.home || bat.base >= 1) && !all.some(q => q.force);   // 외야로 빠진 공으로 1루를 밟음: 앞 주자가 욕심내다 잡히거나 외야수가 더듬었어도 안타
      this.result = { kind, text, outs: n, runs, bases, dist: H.dist, hit: clean || ['single', 'double', 'triple', 'inside', 'hr'].includes(kind), t: this.t };
    }
  }
  BB.Play = Play; BB.play = { POST, SKILL, RUN, spot };
})();
