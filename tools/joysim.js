// 가짜 조이콘: 몸짓(시간 → 조이콘 자세·손 위치)을 받아 진짜 조이콘이 보낼 0x30 입력 리포트를 만듦 (시험·화면 확인용)
//  motion(t) → { top: [x,y,z] 어깨 버튼 쪽 끝이 가리키는 방향, face: [x,y,z] 버튼 면이 보는 방향,
//                p: [x,y,z] 손 위치(m), zr: 트리거(ZR·ZL)를 누르고 있나 }   세상: x 앞 · y 왼쪽 · z 위
//  reports(motion, dur, { kind: 'R' | 'L', bias: [x,y,z] 자이로 영점 어긋남(눈금), clock: { n } 첫 바이트에 적는 조이콘 시계 (리포트마다 3씩. 안 주면 늘 0) })
//    → DataView 배열 (리포트 하나 = 0.015초, 샘플 3개)
//  가속도 = 손의 가속도/9.8 + 위(중력 반대), 자이로 = 몸체 기준 회전 속도. ±8g · ±2293도/초에서 잘림
(function (root) {
  'use strict';
  const G = 9.80665, GYRO = 1 / 14.2842, ACC = 1 / 4096, H = 1e-4;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = a => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  function axes(m, kind) {   // 몸체 X·Y·Z축의 세상 방향 (오른쪽 조이콘은 Z가 뒷면 쪽)
    const X = nrm(m.top);
    let F = sub(m.face, X.map(v => v * dot(m.face, X))); F = nrm(F);
    const Z = kind === 'L' ? F : F.map(v => -v);
    return [X, cross(Z, X), Z];
  }
  function sample(motion, t, kind) {
    const a = axes(motion(t - H), kind), b = axes(motion(t + H), kind), c = axes(motion(t), kind);
    // 세상 기준 회전 속도: dR/dt·Rᵀ 의 반대칭 부분
    const dR = k => [0, 1, 2].map(i => (b[k][i] - a[k][i]) / (2 * H));
    const w = [0, 0, 0];
    for (let k = 0; k < 3; k++) { const d = dR(k), v = cross(c[k], d); w[0] += v[0] / 2; w[1] += v[1] / 2; w[2] += v[2] / 2; }
    const p0 = motion(t - H).p || [0, 0, 0], p1 = motion(t).p || [0, 0, 0], p2 = motion(t + H).p || [0, 0, 0];
    const acc = [0, 1, 2].map(i => (p2[i] - 2 * p1[i] + p0[i]) / (H * H) / G + (i === 2 ? 1 : 0));
    return { f: c.map(e => dot(acc, e)), w: c.map(e => dot(w, e) * 180 / Math.PI), zr: !!motion(t).zr };
  }
  const i16 = v => Math.max(-32768, Math.min(32767, Math.round(v)));
  function reports(motion, dur, opt = {}) {
    const kind = opt.kind || 'R', bias = opt.bias || [0, 0, 0], out = [];
    for (let t = 0; t + 0.015 <= dur + 1e-9; t += 0.015) {
      const dv = new DataView(new ArrayBuffer(48));
      if (opt.clock) dv.setUint8(0, (opt.clock.n = (opt.clock.n + 3) & 255));
      dv.setUint8(1, 0x80);
      dv.setUint8(5, 0x00); dv.setUint8(6, 0x08); dv.setUint8(7, 0x80);    // 두 스틱 가운데 (2048, 2048)
      dv.setUint8(8, 0x00); dv.setUint8(9, 0x08); dv.setUint8(10, 0x80);
      let zr = false;
      for (let k = 0; k < 3; k++) {
        const s = sample(motion, t + k * 0.005, kind), o = 12 + k * 12;
        zr = zr || s.zr;
        for (let i = 0; i < 3; i++) dv.setInt16(o + 2 * i, i16(s.f[i] / ACC), true);
        for (let i = 0; i < 3; i++) dv.setInt16(o + 6 + 2 * i, i16(s.w[i] / GYRO + bias[i]), true);
      }
      if (zr) { if (kind === 'L') dv.setUint8(4, 0x80); else dv.setUint8(2, 0x80); }
      out.push(dv);
    }
    return out;
  }
  // 자주 쓰는 몸짓 -------------------------------------------------------------
  // 볼링: 어깨(높이 1.4m)를 중심으로 팔(0.65m)이 앞뒤로. th(t) = 팔 각도(도, 0 아래 · + 앞 · - 뒤)
  //  grip 'forearm' 조이콘이 팔을 따라 손끝 쪽을 가리킴(기본) · 'hammer' 팔에 수직으로 앞을 가리킴(망치 쥐듯)
  //  bend: 손목을 앞으로 꺾어 쥔 각도(도). 리모컨처럼 쥐면 20~40° (forearm일 때만)
  //  heading: 서 있는 방향(도) · yaw(t): 휘두르는 면이 왼쪽(+)으로 돈 각도(도) · twist(t): 손목을 위에서 볼 때 반시계로 비튼 각도(도)
  function bowl(th, opt = {}) {
    const R = Math.PI / 180, heading = (opt.heading || 0) * R, sh = [0, 0, 1.4];
    const yaw = typeof opt.yaw === 'function' ? opt.yaw : () => opt.yaw || 0;
    const twist = opt.twist || (() => 0), grip = opt.grip || 'forearm', zr = opt.zr || (() => false), bc = Math.cos((opt.bend || 0) * R), bs = Math.sin((opt.bend || 0) * R);
    return t => {
      const a = th(t) * R, hd = heading + yaw(t) * R;
      const f = [Math.cos(hd), Math.sin(hd), 0], up = [0, 0, 1], side = cross(up, f);   // side = 왼쪽
      const arm = [f[0] * Math.sin(a), f[1] * Math.sin(a), -Math.cos(a)];
      const fwdOfArm = [f[0] * Math.cos(a), f[1] * Math.cos(a), Math.sin(a)];         // 팔에 수직, 팔이 아래일 때 앞
      const tw = twist(t) * R;
      // 손목 비틀기: 팔 축을 중심으로 돌림 (위에서 볼 때 반시계 = 팔이 아래를 가리킬 때 -팔 축 기준 +)
      const rot = v => { const k = arm.map(x => -x), c = Math.cos(tw), s = Math.sin(tw), kv = cross(k, v), kd = dot(k, v); return v.map((x, i) => x * c + kv[i] * s + k[i] * kd * (1 - c)); };
      const top = rot(grip === 'hammer' ? fwdOfArm : arm.map((v, i) => v * bc + fwdOfArm[i] * bs));
      const face = rot(grip === 'hammer' ? side.map(x => -x) : fwdOfArm.map((v, i) => v * bc - arm[i] * bs));
      return { top, face, p: [sh[0] + arm[0] * 0.65, sh[1] + arm[1] * 0.65, sh[2] + arm[2] * 0.65], zr: zr(t) };
    };
  }
  // 시간표 [[초, 값] …] 사이를 부드럽게 (가운데가 가장 빠름: 1.5 × 거리 / 시간)
  const seg = K => t => { let v = K[0][1]; for (let i = 1; i < K.length && t > K[i - 1][0]; i++) { const [a, b] = [K[i - 1], K[i]], u = Math.min(1, (t - a[0]) / (b[0] - a[0] || 1e-6)); v = a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u); } return v; };
  const deg = Math.PI / 180, aim = (az, el) => [Math.cos(el * deg) * Math.cos(az * deg), Math.cos(el * deg) * Math.sin(az * deg), Math.sin(el * deg)];
  // 테니스: 라켓을 뒤로 뺐다가 몸 앞(0°)을 지나 휘두름. s: 1 오른쪽→왼쪽(오른손 포핸드) · -1 왼쪽→오른쪽, tc: 맞는(가장 빠른) 순간(초), v: 그때 빠르기(도/초)
  //  back 뒤로 빼는 각도 · backV 빼는 빠르기 · hold 빼고 기다리는 시간(초) · lift 빼면서 들어 올리는 높이(도. 있으면 멈추지 않고 둥글게 이어짐) · up 조이콘이 팔뚝에서 위로 선 각도(라켓처럼 쥐면 60~80)
  function tennis(s, tc, { v = 900, back = 100, past = 60, backV = 500, hold = 0, lift = 0, up = 0 } = {}) {
    const D = 1.5 * (back + past) / v, t1 = tc - D / 2, t2 = tc + D / 2, Tb = 1.5 * back / backV, t0 = t1 - hold - Tb;
    const az = seg([[0, 0], [t0, 0], [t0 + Tb, -back], [t1, -back], [t2, past], [t2 + 0.7, 0]]);
    const el = lift ? seg([[0, 10], [t0, 10], [t0 + 0.7 * Tb, lift], [t1 + 0.22 * D, -10], [t2, 10]]) : () => 10;
    const f = t => { const a = s * az(t), e = el(t), top = aim(a, e + up), arm = aim(a, e); return { top, face: aim(a, e + up + 90), p: [0.5 * arm[0], 0.5 * arm[1] - 0.2, 1.35 + 0.5 * arm[2]] }; };
    return Object.assign(f, { from: t0, end: t2 + 0.7 });
  }
  // 서브·스매시: 라켓 끝이 앞(0°) → 위(90°) → 등 뒤(200°)로 넘어갔다가 앞으로 내려침. K = 시간표, tilt: 옆으로 기운 각도, up: 위와 같음
  function overhead(K, { tilt = 20, up = 0 } = {}) {
    const th = seg(K), lean = v => [v[0], v[1] * Math.cos(tilt * deg) + v[2] * Math.sin(tilt * deg), v[2] * Math.cos(tilt * deg) - v[1] * Math.sin(tilt * deg)];
    const at = a => lean([Math.cos(a * deg), 0, Math.sin(a * deg)]);
    return t => { const a = th(t), arm = at(a); return { top: at(a + up), face: at(a + up + 90), p: [0.45 * arm[0], 0.45 * arm[1] - 0.2, 1.4 + 0.45 * arm[2]] }; };
  }
  // 카트: 가로로 쥐고 핸들처럼 꺾음. th(t) = 핸들 각도(도, + 오른쪽), r: 손이 도는 중심에서 조이콘까지(m. 팔째 돌리면 0.2~0.3), lay: 핸들이 뒤로 누운 각도(도), kind: 'R' | 'L'
  function wheel(th, { r = 0.2, lay = 30, kind = 'R' } = {}) {
    const U = [Math.sin(lay * deg), 0, Math.cos(lay * deg)], N = [-U[2], 0, U[0]];   // 핸들 면에서 위 · 나를 보는 쪽
    return t => { const a = th(t) * deg, c = Math.cos(a), n = Math.sin(a), right = [-U[0] * n, -c, -U[2] * n], up = [U[0] * c, -n, U[2] * c];
      return { top: kind === 'L' ? right.map(v => -v) : right, face: N, p: up.map((v, i) => r * v + (i === 2 ? 1 : 0)) }; };
  }
  // 야구 방망이: 앞(TV, 0°)에 투수. 옆으로 서서 어깨 위에 세웠다가 휘두르면 맞는 순간(tc초, v도/초) 방망이는 몸 앞 = 오른손이면 오른쪽(-90°)으로 뻗음. hand: 1 오른손 · -1 왼손
  //  back 맞는 자리에서 뒤로 얼마나 돌려 두나 · past 지나쳐 도는 각도 · load 치기 전에 더 빼는 각도(도)와 빼는 빠르기 loadV · up0 세워 둔 높이(도) · low 맞을 때 높이 · rise 맞은 뒤 높이(올려 치기)
  function bat(hand, tc, { v = 1300, back = 110, past = 110, load = 25, loadV = 160, hold = 0.12, up0 = 55, low = -8, rise = 20 } = {}) {
    const D = 1.5 * (back + load + past) / v, u0 = (back + load) / (back + load + past), sm = u => u * u * (3 - 2 * u); let k = 0.5; for (let i = 0; i < 40; i++) k -= (sm(k) - u0) / Math.max(0.3, 6 * k * (1 - k));   // 맞는 자리를 지나는 때
    const t1 = tc - k * D, t2 = t1 + D, T = Math.max(0.1, 1.5 * load / loadV), t0 = t1 - hold - T, az = seg([[0, -back], [t0, -back], [t0 + T, -back - load], [t1, -back - load], [t2, past], [t2 + 0.9, -back]]), el = seg([[0, up0], [t1 - 0.4 * hold, up0], [t1 + 0.42 * (tc - t1), low], [tc, low + 0.25 * (rise - low)], [t2, rise], [t2 + 0.9, up0]]);
    const f = t => { const a = hand * (az(t) - 90), e = el(t), top = aim(a, e); return { top, face: aim(a, e + 90), p: [0.35 * top[0], 0.35 * top[1], 1.1 + 0.3 * top[2]] }; }; return Object.assign(f, { from: t0, end: t2 + 0.9 });
  }
  // 야구 던지기: 가슴 앞(20°)에서 팔을 위로 해서 뒤(200°)로 젖혔다가 앞으로 뿌림. tc 가장 빠른 순간, v 그때 빠르기, wind 젖히는 데 걸리는 시간
  function pitch(tc, { v = 1300, wind = 0.55, hold = 0.05, tilt = 20 } = {}) { const D = 1.5 * 220 / v, t1 = tc - D / 2; return Object.assign(overhead([[0, 20], [t1 - hold - wind, 20], [t1 - hold, 200], [t1, 200], [t1 + D, -20], [t1 + D + 0.8, 20]], { tilt }), { from: t1 - hold - wind, end: t1 + D + 0.8 }); }
  // 골프채: 공 앞(0°)에 섰다가 뒤(-)로 뺐다가 휘둘러 지나감(+). K = 시간표 [[초, 각도] …], tc 공 자리를 지나는 때
  //  face 바라보는 쪽(도. 0 = TV) · lean 늘어뜨린 채가 앞으로 기운 각도 · hand 1 오른손 · -1 왼손 · twist(t) 손목 비틀기(도, 위에서 볼 때 반시계 +) · zr(t) 버튼 · pause 뒤에서 쉬는 시간
  function golf(tc, { v = 900, back = 120, past = 110, backV = 260, pause = 0.05, face = -90, lean = 32, hand = 1, twist = () => 0, zr = () => false, up = 0 } = {}) {
    const D = 1.5 * (back + past) / v, u0 = back / (back + past), sm = u => u * u * (3 - 2 * u); let k = 0.5; for (let i = 0; i < 40; i++) k -= (sm(k) - u0) / Math.max(0.3, 6 * k * (1 - k)); const t1 = tc - k * D, t2 = t1 + D, Tb = 1.5 * back / backV, t0 = t1 - pause - Tb;
    const th = seg([[0, 0], [t0, 0], [t0 + Tb, -back], [t1, -back], [t2, past], [t2 + 0.35, past], [t2 + 1.5, 0]]), f = aim(face, 0), ref = [f[0] * Math.sin(lean * deg), f[1] * Math.sin(lean * deg), -Math.cos(lean * deg)], go = cross([0, 0, 1], f).map(q => q * hand), n = cross(ref, go), dn = up ? -1 : 1;   // go = 과녁 쪽 (오른손이면 왼쪽)
    const m = t => { const a = th(t) * deg, d = ref.map((q, i) => q * Math.cos(a) + go[i] * Math.sin(a)), w = -twist(t) * deg, kv = cross(d, n); return { top: d.map(q => q * dn), face: n.map((q, i) => q * Math.cos(w) + kv[i] * Math.sin(w)), p: d.map((q, i) => q * 0.62 + (i === 2 ? 1.35 : 0)), zr: zr(t) }; };
    return Object.assign(m, { from: t0, end: t2 + 1.5, th });
  }
  const api = { reports, sample, bowl, tennis, overhead, wheel, bat, pitch, golf, GYRO, ACC };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JoySim = api;
})(typeof window !== 'undefined' ? window : globalThis);
