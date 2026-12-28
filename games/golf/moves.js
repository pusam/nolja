/* ============================================================
 * 하늘섬 골프 — 조이콘을 골프채처럼 (센서 값 하나하나를 1초에 200번 봄. shared/joycon.js의 'sample')
 *
 *  watch(jc, 'full' 휘두르기 · 'putt' 굴리기 · null)   지금 이 조이콘에서 무엇을 기다리나
 *  tell(jc, { pow 0~1.15, err 손목이 돌아간 만큼 -1~1, hit 버튼을 누른 채였나, peak 라디안/초, t })   채가 공 자리를 지나간 순간 부름 (게임이 정해 줌)
 *  pose(jc) → { phi 채가 공 자리에서 돈 각도 (라디안. - 뒤 · 0 공 앞 · + 지나침), twist 손목이 돌아간 각도 } → 화면 속 골프채가 그대로 따라 함
 *
 *  gf.hand   1 오른손 · -1 왼손 · 0 아직 모름 (화면 속 친구가 그 손으로 침)
 *
 *  - '공 앞에 선 자세' = 버튼을 누른 순간, 또는 잠깐 가만히 있던 자세. 거기서 조이콘 긴 축이 얼마나 돌았나만 보므로 어떻게 쥐어도, 어느 쪽을 보고 서도 됨
 *  - 처음 움직인 쪽이 뒤 (그래서 왼손잡이도 그대로 됨). 뒤로 뺐다가 처음 자세를 다시 지나는 순간이 '딱'
 *  - 세기 = 그 무렵 가장 빨랐던 빠르기 (손목만 비튼 것은 뺌) · 천천히 내려놓는 것은 안 침 · 공 앞에서 멈춰도 충분히 빨랐으면 침
 * ============================================================ */
(() => {
  'use strict';
  const GF = window.GF = window.GF || {}, JC = window.Nolja.joycon, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), DT = 0.005, TAU = Math.PI * 2, B = JC.BTN;
  const HOLD = B.SHOULDER | B.TRIGGER | B.SL | B.SR | B.A | B.B | B.X | B.Y | B.UP | B.DOWN | B.LEFT | B.RIGHT;
  //  still 가만히 · on 뒤로 빼기 시작한 것으로 보는 각도 · amp 적어도 이만큼 뺐어야 침 · min 이보다 느리면 안 침 · full 세기 1의 빠르기(라디안/초) · bend 빠르기 → 세기의 굽이
  const WAY = { full: { still: 0.6, on: 0.2, amp: 0.55, min: 3.6, full: 15.5, bend: 1.12 }, putt: { still: 0.2, on: 0.075, amp: 0.1, min: 0.5, full: 4, bend: 1.5 } };
  const T = { x: 0, y: 0, z: 0 }, W = { x: 0, y: 0, z: 0 }, Z = { x: 0, y: 0, z: 0 }, AX = { x: 0, y: 0, z: 1 }, LONG = { x: 1, y: 0, z: 0 }, dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, copy = (o, v) => { o.x = v.x; o.y = v.y; o.z = v.z; return o; };
  const toward = (o, v, k) => { o.x += (v.x - o.x) * k; o.y += (v.y - o.y) * k; o.z += (v.z - o.z) * k; const n = Math.hypot(o.x, o.y, o.z) || 1; o.x /= n; o.y /= n; o.z /= n; return o; };
  const of = jc => jc.gf || (jc.gf = { way: null, st: 'ready', ref: null, z0: { x: 0, y: 0, z: 1 }, side: null, phi: 0, twist: 0, low: 0, peak: 0, near: new Float32Array(16), n: 0, quiet: 0, held: false, press: -9, free: -9, t0: 0, high: 0, hand: 0, flip: 0 });
  const M = { tell: null, WAY };
  M.watch = (jc, way) => { const m = of(jc); if (m.way === way) return; m.way = way; m.st = 'ready'; m.low = m.peak = 0; m.quiet = 0; if (way && jc.q) reset(jc, m); };
  function reset(jc, m) { JC.toWorld(jc, LONG, T); JC.toWorld(jc, AX, Z); m.ref = copy(m.ref || {}, T); copy(m.z0, Z); m.phi = 0; m.low = 0; m.peak = 0; }
  M.sample = (jc, s, mag, t) => {
    const m = jc.gf; if (!m || !m.way || !jc.q || !jc.w) return; const K = WAY[m.way]; JC.toWorld(jc, LONG, T); JC.rateWorld(jc, W); JC.toWorld(jc, AX, Z); if (!m.ref) reset(jc, m);
    const roll = dot(W, T), w = Math.sqrt(Math.max(0, W.x * W.x + W.y * W.y + W.z * W.z - roll * roll)), held = !!((jc.hold || 0) & HOLD); m.near[m.n++ & 15] = w; m.quiet = w < K.still ? m.quiet + DT : 0;
    let c = clamp(dot(T, m.ref), -1, 1), ang = Math.acos(c); if (held && !m.held) { m.press = t; if (m.st !== 'down' && w < 2.2 && ang < 1) { reset(jc, m); m.st = 'ready'; c = 1; ang = 0; } } if (!held && m.held) m.free = t; m.held = held;
    if (m.quiet > 0.12 && (ang < 0.6 && m.st !== 'down' || m.quiet > (held ? 3 : 1.4))) { const k = ang < 0.6 ? 0.03 : 0.08; toward(m.ref, T, k); toward(m.z0, Z, k); if (m.quiet > 0.2 && ang < 0.6) { m.st = 'ready'; m.low = m.peak = 0; } c = clamp(dot(T, m.ref), -1, 1); }
    // 처음 자세에서 어느 쪽으로 얼마나
    const px = T.x - m.ref.x * c, py = T.y - m.ref.y * c, pz = T.z - m.ref.z * c, pl = Math.hypot(px, py, pz) || 1e-6, d = { x: px / pl, y: py / pl, z: pz / pl };
    if (m.st === 'ready' && Math.atan2(pl, c) > K.on && w > K.still) { m.side = m.side ? copy(m.side, d) : d; m.st = 'back'; m.low = m.phi = 0; m.peak = 0; m.t0 = t; }
    let phi = m.side ? -Math.atan2(dot(T, m.side), c) : 0; while (phi - m.phi > Math.PI) phi -= TAU; while (phi - m.phi < -Math.PI) phi += TAU; const up = phi - m.phi; m.phi = clamp(phi, -4.6, 4.6); turned(m);
    if (m.st === 'back') { if (phi < m.low) { m.low = phi; m.peak = 0; if (phi > -1.2 && phi < -0.12) toward(m.side, d, 0.04); } else if (phi > m.low + (m.way === 'putt' ? 0.025 : 0.12) && up > 0) { m.st = 'down'; m.peak = 0; } }
    if (m.st === 'down') {
      if (phi < m.low) { m.st = 'back'; m.low = phi; m.peak = 0; } else { m.peak = Math.max(m.peak, w); const early = -Math.min(0.13, w * 0.0085), stop = w < m.peak * 0.34 && m.peak > K.min * 1.4 && phi > m.low * 0.5; if (phi >= early || stop) take(jc, m, K, t); }
    } else if (m.st === 'thru') { m.high = Math.max(m.high, phi); if (phi < -K.amp * 0.8 && m.high > 0.15) { m.st = 'back'; m.low = phi; m.peak = 0; m.t0 = t; } }   // 멈추지 않고 이어서 휘두르기 (진자처럼)
  };
  function turned(m) {   // 긴 축 둘레로 손목이 돌아간 각도
    const a = dot(m.z0, T), b = dot(Z, T), ax = m.z0.x - T.x * a, ay = m.z0.y - T.y * a, az = m.z0.z - T.z * a, bx = Z.x - T.x * b, by = Z.y - T.y * b, bz = Z.z - T.z * b, s = (ay * bz - az * by) * T.x + (az * bx - ax * bz) * T.y + (ax * by - ay * bx) * T.z, c = ax * bx + ay * by + az * bz; m.twist = Math.abs(s) + Math.abs(c) > 0.02 ? Math.atan2(s, c) : 0;
  }
  function take(jc, m, K, t) {
    const amp = -m.low; let peak = 0; for (const v of m.near) if (v > peak) peak = v; peak = Math.min(peak, m.peak) || peak; m.st = 'thru'; m.high = m.phi; if (amp < K.amp || peak < K.min) { if (amp < K.amp) m.st = 'ready'; m.low = 0; return; }
    const pow = clamp(Math.pow(peak * JC.sensitivity / K.full, K.bend), 0.03, 1.15), hand = Math.hypot(m.ref.x, m.ref.y) > 0.15 && m.ref.x * m.side.y - m.ref.y * m.side.x > 0 ? -1 : 1, tw = m.twist * hand, err = Math.sign(tw) * clamp((Math.abs(tw) - 0.25) / 0.85, 0, 1) * (m.way === 'putt' ? 0.3 : 0.6), hit = m.held || t - m.free < 0.35 || (m.press > m.t0 - 0.3 && t - m.free < 0.8);
    if (amp > K.amp * 1.4 && Math.hypot(m.ref.x, m.ref.y) > 0.3) { if (!m.hand) m.hand = hand; else if (hand === m.hand) m.flip = 0; else if (++m.flip > 1) { m.hand = hand; m.flip = 0; } }   // 어느 손잡이인지는 두 번 잇달아 달라야 바꿈
    m.low = 0; if (M.tell) M.tell(jc, { pow, err, hit, peak, amp, t });
  }
  M.pose = jc => { const m = jc.gf; return m && m.way && m.ref ? m : null; };
  GF.moves = M;
})();
