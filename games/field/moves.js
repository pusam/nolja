/* ============================================================
 * 동물 운동회 — 조이콘 몸짓 알아듣기 (센서 값 하나하나를 1초에 200번 봄. shared/joycon.js의 'sample')
 *
 *  look(jc, 무엇, 살살)   지금 이 조이콘에서 무엇을 기다리나: 'step' 팔을 앞뒤로 흔들기 · 'flick' 당기기 · 까딱하기 · null. 살살 = 문턱을 낮춤 (아이 도움)
 *  tell(jc, 무엇, t초, 세기)   알아들었을 때 부름 (게임이 정해 줌)
 *  arm(jc)               달리는 동안 팔이 앞으로 나간 정도 -1~1 (안 흔들면 null) → 화면 속 팔이 그대로 따라 함
 *  level(jc, dt)         지금 쥔 자세를 '평평함'으로 삼음 (준비하는 동안 계속 부름) · tilt(jc) → [오른쪽, 앞] 기운 만큼 (1 = 30°)
 *  face(jc, dt)          TV가 어느 쪽인지 살핌 (가만히 가리키는 쪽) · body(jc, 세상 벡터) → [왼쪽, 위, 앞]
 *
 *  - 흔들기: 팔이 한쪽으로 휙 돌기 시작할 때마다 한 걸음. 반대쪽으로 돌거나 멈칫한 뒤라야 다음 걸음
 *  - 당기기 · 까딱: 손이 갑자기 빨라진 순간. 제자리로 되돌아가는 움직임은 안 셈 (처음 움직인 쪽을 기억해 두고 반대쪽이면 넘김)
 *    정말로 뛰어도 됨: 몸이 떠 있는 동안과 내려앉는 '쿵'은 안 셈
 * ============================================================ */
(() => {
  'use strict';
  const FD = window.FD = window.FD || {}, JC = window.Nolja.joycon, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), DT = 0.005, TAU = Math.PI * 2, wrap = a => a - Math.round(a / TAU) * TAU;
  const STEP = { on: 150, gap: 0.085 }, FLICK = { on: 0.72, gap: 0.26, turn: 7.85, back: 1.4, weak: 0.32 };   // on 문턱 (도/초 · g) · gap 다음까지 적어도 (초) · turn 이만큼 도는 것(라디안/초)을 1g로 침 · back 되돌아가는 움직임을 안 세는 동안 · weak 방금 것의 이만큼도 안 되면 손을 되돌리다 멈추는 것
  const W = { x: 0, y: 0, z: 0 }, T = { x: 0, y: 0, z: 0 }, L = { x: 0, y: 0, z: 0 }, v3 = { x: 0, y: 0, z: 0 };
  const fresh = () => ({ look: null, soft: 1, last: -9, dir: [0, 0, 0], peak: 0, low: true, ax: [0, 0, 0], F: null, hx: 0, hy: 0, c: 0, s: 0, swing: 0, calm: 1, ref: null, top: 0, skip: null, usual: 0, fly: 0, landed: -9, u0: null, f: null, r: null, yaw: null, still: 0, sure: false });
  const of = jc => jc.fd || (jc.fd = fresh()), M = { tell: null };

  M.look = (jc, what, soft) => { const m = of(jc); m.soft = soft ? 0.72 : 1; if (m.look === what) return; m.look = what; m.last = -9; m.peak = 0; m.low = true; m.calm = 1; m.ref = m.skip = null; m.fly = m.usual = 0; };
  M.sample = (jc, s, mag, t) => { const m = jc.fd; if (!m || !m.look || !jc.q || !jc.w) return; if (m.look === 'step') step(jc, m, mag, t); else flick(jc, m, s, t); };
  const say = (jc, what, t, pow) => { if (M.tell) M.tell(jc, what, t, pow); };

  // ---------- 팔 흔들기 ----------
  function step(jc, m, mag, t) {
    JC.rateWorld(jc, W); const n = Math.hypot(W.x, W.y, W.z) || 1, d = m.dir, cos = (W.x * d[0] + W.y * d[1] + W.z * d[2]) / n; sway(jc, m, mag, n);
    const on = STEP.on * m.soft / JC.sensitivity; if (mag < Math.min(m.peak * 0.5, on * 0.8)) m.low = true; const hold = () => { d[0] = W.x / n; d[1] = W.y / n; d[2] = W.z / n; };
    if (mag > on && (m.low || cos < -0.2) && t - m.last > STEP.gap) { m.last = t; m.low = false; m.peak = mag; hold(); say(jc, 'step', t, clamp(mag / 600, 0, 1)); } else if (mag > m.peak && cos > 0) { m.peak = mag; hold(); }
  }
  // 팔이 도는 축을 알아내서, 그 면 안에서 조이콘 끝이 평소보다 얼마나 올라왔나 (앞으로 흔들면 끝이 올라옴)
  function sway(jc, m, mag, n) {
    JC.tipWorld(jc, T); m.hx += (T.x - m.hx) * 0.004; m.hy += (T.y - m.hy) * 0.004; const a = m.ax;
    if (mag > 90) { const k = 0.012 * Math.min(1.5, mag / 300), sg = a[0] * W.x + a[1] * W.y + a[2] * W.z < 0 ? -1 : 1; a[0] += (sg * W.x / n - a[0]) * k; a[1] += (sg * W.y / n - a[1]) * k; a[2] += (sg * W.z / n - a[2]) * k; }
    const h = Math.hypot(a[0], a[1]), hd = Math.hypot(m.hx, m.hy); let fx, fy; if (h > 0.25) { fx = a[1] / h; fy = -a[0] / h; } else if (hd > 0.2) { fx = m.hx / hd; fy = m.hy / hd; } else if (m.F) [fx, fy] = m.F; else { fx = 1; fy = 0; }
    const near = hd > 0.2 ? fx * m.hx + fy * m.hy : m.F ? fx * m.F[0] + fy * m.F[1] : 1; if (near < 0) { fx = -fx; fy = -fy; } m.F = [fx, fy];
    const g = Math.atan2(T.z, T.x * fx + T.y * fy), k = m.c || m.s ? 0.005 : 1; m.c += (Math.cos(g) - m.c) * k; m.s += (Math.sin(g) - m.s) * k; m.swing = clamp(wrap(g - Math.atan2(m.s, m.c)) / 0.6, -1.15, 1.15);
  }
  M.arm = (jc, now) => { const m = jc.fd; return m && m.look === 'step' && now - m.last < 1 ? Math.tanh(1.6 * m.swing) / 0.92 : null; };   // 조금만 흔들어도 보이게, 크게 흔들면 끝까지

  // ---------- 당기기 · 까딱하기 ----------
  function flick(jc, m, s, t) {
    const u = jc.up; if (!u) return; const an = Math.hypot(s.ax, s.ay, s.az); if (an < 0.45) m.fly += DT; else { if (m.fly > 0.13) m.landed = t; m.fly = 0; }
    v3.x = s.ax - u.x; v3.y = s.ay - u.y; v3.z = s.az - u.z; JC.toWorld(jc, v3, L); JC.rateWorld(jc, W); const f = [L.x, L.y, L.z, W.x / FLICK.turn, W.y / FLICK.turn, W.z / FLICK.turn], q = Math.hypot(...f), low = FLICK.on * m.soft / JC.sensitivity, on = Math.max(low, m.usual * FLICK.weak * clamp((1.1 - t + m.last) / 0.4, 0, 1));
    if (t - m.last < 0.16) { m.top = Math.max(m.top, q); m.usual = Math.max(m.usual, m.top); } if (m.skip) { if (t - m.skip.t > 0.16) m.skip = null; else if (q > m.top * 1.35 && q > on) { const k = m.skip; m.skip = null; m.ref = k.f; take(k.t); return; } }   // 되돌아가는 줄 알았는데 훨씬 세면 그게 진짜
    if (q < low * 0.5) { m.calm += DT; return; } if (q <= on) return; if (L.z < -0.6 * Math.hypot(L.x, L.y, L.z) && q < 1.1 && Math.hypot(f[3], f[4], f[5]) < 0.35) return;   // 뛰려고 살짝 앉는 것은 아직 아님
    const ready = m.calm > 0.015 && t - m.last > FLICK.gap && m.fly < 0.05 && t - m.landed > 0.22; m.calm = 0; if (!ready) return;
    if (m.ref && t - m.last < FLICK.back) { let d = 0, r = 0; for (let i = 0; i < 6; i++) { d += f[i] * m.ref[i]; r += m.ref[i] * m.ref[i]; } if (d < -0.3 * q * Math.sqrt(r)) { m.skip = { t, f }; return; } }
    m.ref = m.ref && t - m.last < 4 ? m.ref.map((v, i) => v * 0.6 + f[i] * 0.4) : f; take(t);
    function take(at) { m.last = at; m.top = q; m.usual = m.usual * 0.5 + q * 0.5; say(jc, 'flick', at, clamp((q - 0.5) / 2, 0, 1)); }
  }

  // ---------- 숟가락처럼 들고 기울이기: 중력만 봐서 오래 해도 안 틀어짐 ----------
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, unit = v => { const n = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / n, y: v.y / n, z: v.z / n }; };
  M.level = (jc, dt) => {
    const u = jc.up, m = of(jc); if (!u) return; const k = m.u0 ? 1 - Math.exp(-dt * 7) : 1, o = m.u0 || { x: 0, y: 0, z: 0 }, c = m.u0 = unit({ x: o.x + (u.x - o.x) * k, y: o.y + (u.y - o.y) * k, z: o.z + (u.z - o.z) * k });
    const a = Math.abs(c.x) < 0.82 ? { x: jc.tip || 1, y: 0, z: 0 } : { x: 0, y: 0, z: jc.kind === 'L' ? -1 : 1 }, d = dot(a, c), F = m.f = unit({ x: a.x - c.x * d, y: a.y - c.y * d, z: a.z - c.z * d }); m.r = { x: F.y * c.z - F.z * c.y, y: F.z * c.x - F.x * c.z, z: F.x * c.y - F.y * c.x };   // 눕혀 쥐면 끝이 앞, 세워 쥐면 단추 뒷면이 앞
  };
  M.tilt = jc => { const m = jc.fd, u = jc.up; if (!m || !m.u0 || !u) return null; return [-Math.asin(clamp(dot(u, m.r), -1, 1)) / 0.5236, -Math.asin(clamp(dot(u, m.f), -1, 1)) / 0.5236]; };

  // ---------- TV가 어느 쪽인가 ----------
  M.face = (jc, dt) => {
    if (!jc.q) return; const m = of(jc); JC.tipWorld(jc, T); JC.rateWorld(jc, W); const flat = Math.hypot(T.x, T.y), yaw = Math.atan2(T.y, T.x); if (m.yaw === null) m.yaw = flat > 0.2 ? yaw : 0; if (flat <= 0.35 || Math.hypot(W.x, W.y, W.z) >= 1.5) { m.still = 0; return; } m.still += dt; if (!m.sure) { if (m.still > 0.4) { m.sure = true; m.yaw = yaw; } return; } const d = wrap(yaw - m.yaw); m.yaw += d * Math.min(1, dt / (Math.abs(d) < 0.9 ? 0.8 : 3));
  };
  M.body = (jc, v) => { const m = of(jc), c = Math.cos(m.yaw || 0), s = Math.sin(m.yaw || 0); return [-(v.x * s - v.y * c), v.z, v.x * c + v.y * s]; };
  M.throwArm = jc => M.body(jc, JC.armWorld(jc, L));
  M.STEP = STEP; M.FLICK = FLICK; FD.moves = M;
})();
