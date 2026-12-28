/* ============================================================
 * 별밤 야구 — 공 (던진 공의 길 · 방망이에 맞는 셈 · 날아가는 셈). 화면 없이 숫자만
 *
 *  자리는 모두 m: x 오른쪽(1루 쪽) · y 앞쪽(외야) · h 높이. 홈 플레이트 = (0, 0)
 *  진짜 야구장의 ⅔쯤 크기라, 화면에 보이는 거리는 BB.ball.show(m)로 진짜처럼 늘려서 보여 줌
 *
 *  fence(각도)       외야 담장까지의 거리 (각도 0 = 가운데, 오른쪽 +, 라디안. 파울 선은 ±45°)
 *  pitch({ kind, pow, x, h, from })   던진 공 하나: { T 방망이 앞까지 걸리는 시간, pos(t) → { x, y, h }, kph, strike }
 *      kind 'fast' 빠른 공 · 'slow' 느린 공 · 'left'/'right' 화면 왼쪽·오른쪽으로 휘는 공 · 'drop' 뚝 떨어지는 공
 *  contact({ dt, win, pow, loft, x, h, side, rnd })   휘두른 때(dt: 음수 = 빠름)로 { miss } | { foul, ev 세기, la 뜨는 각, sa 좌우 각, q 잘 맞은 정도, sweet }
 *  flight(맞은 공)   땅에 닿고 굴러 멈출 때까지의 길 { P: [x, y, h …], n, land 처음 땅에 닿는 칸, hr 담장을 넘는 칸, dist, … }
 * ============================================================ */
(() => {
  'use strict';
  const BB = window.BB = window.BB || {};
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, RAD = Math.PI / 180;
  const PARK = { base: 18, mound: 12, line: 58, center: 72, wall: 3.2, side: 9, back: 11 };   // side 파울 선에서 관중석까지 · back 홈 뒤 그물까지
  const D = PARK.base * Math.SQRT1_2, BASES = [[0, 0], [D, D], [0, D * 2], [-D, D]];          // 홈 · 1루 · 2루 · 3루
  const G = 9.8, DRAG = 0.0061, STEP = 1 / 60, ZONE = { x: 0.3, lo: 0.42, hi: 1.12 }, PLANE = 0.5;   // PLANE: 방망이가 공을 만나는 자리 (홈에서 앞으로)
  const show = m => Math.round(m * 1.65);
  // 정규 분포 (난수 함수는 부르는 쪽에서: 시험에서 똑같이 되풀이하게)
  const gauss = rnd => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };

  const fence = a => PARK.line + (PARK.center - PARK.line) * Math.max(0, Math.cos(2 * clamp(a, -Math.PI / 4, Math.PI / 4)));
  const inPlay = a => Math.abs(a) <= Math.PI / 4;
  // 파울 쪽 관중석·그물에 닿았나
  const stands = (x, y) => { const a = Math.atan2(x, y); if (inPlay(a)) return false; if (y < -PARK.back) return true; const off = (Math.abs(x) - y) * Math.SQRT1_2; return off > PARK.side + Math.max(0, 6 - Math.max(0, y) * 0.3); };

  // ---------- 던진 공 ----------
  //  bend: 처음 가던 쪽에서 끝까지 옆으로 휘는 만큼(m) · sink: 아래로 떨어지는 만큼 · late: 클수록 끝에서 갑자기
  const KINDS = {
    fast: { name: '빠른 공', slow: 1, bend: 0, sink: 0.45, late: 1.9 },
    slow: { name: '느린 공', slow: 1.5, bend: 0, sink: 1.5, late: 1.9 },
    left: { name: '휘는 공', slow: 1.18, bend: -0.95, sink: 0.8, late: 2.4 },
    right: { name: '휘는 공', slow: 1.18, bend: 0.95, sink: 0.8, late: 2.4 },
    drop: { name: '떨어지는 공', slow: 1.22, bend: 0, sink: 1.45, late: 2.8 },
  };
  function pitch(o) {
    const K = KINDS[o.kind] || KINDS.fast, T = lerp(1.12, 0.64, clamp(o.pow, 0, 1)) * K.slow, S = o.from || [0.28, PARK.mound - 0.9, 1.42], tx = o.x || 0, th = o.h === undefined ? 0.8 : o.h, L = S[1] - PLANE;
    const pos = t => { const u = Math.max(0, t / T), w = Math.pow(u, K.late); return { x: S[0] + (tx - K.bend - S[0]) * u + K.bend * w, y: S[1] - L * u, h: Math.max(0.05, S[2] + (th + K.sink - S[2]) * u - K.sink * w) }; };
    return { kind: K === KINDS.fast ? 'fast' : o.kind, name: K.name, T, pos, x: tx, h: th, kph: Math.round(clamp(163 - (T - 0.6) * 78, 62, 165)), strike: Math.abs(tx) <= ZONE.x && th >= ZONE.lo && th <= ZONE.hi, bend: K.bend };
  }

  // ---------- 방망이에 맞기 ----------
  //  때가 맞을수록 가운데로 세게. 빠르면 당겨 치고(오른손 타자는 왼쪽) 늦으면 밀어 침. win의 1.35배를 넘거나 공이 너무 멀면 헛스윙
  //  side: 오른손 타자 1 · 왼손 타자 -1 · loft: 올려 치기 +1 ~ 내려 치기 -1 · boost: 더비에서 더 멀리
  const MISS = 1.35;
  function contact(o) {
    const rnd = o.rnd || Math.random, a = o.dt / o.win, side = o.side || 1, ex = Math.max(0, Math.abs(o.x) - ZONE.x), eh = Math.max(0, ZONE.lo - o.h, o.h - ZONE.hi);
    if (Math.abs(a) > MISS || ex > 0.36 || eh > 0.34) return { miss: true, early: a < 0, far: ex > 0.36 || eh > 0.34 };
    const far = (ex + eh) / 0.42, pow = clamp(o.pow === undefined ? 0.8 : o.pow, 0, 1), loft = clamp(o.loft || 0, -1, 1);
    if (Math.abs(a) > 1) {   // 빗맞음: 파울
      const s = Math.sign(a) * side; return { foul: true, ev: lerp(15, 29, rnd()), la: lerp(8, 68, rnd()), sa: s * lerp(47, 78, rnd()), q: 0.2, early: a < 0 };
    }
    const k = Math.abs(a), q = clamp(1 - 0.62 * Math.pow(k, 1.6) - 0.5 * far, 0.12, 1), sweet = k < 0.27 && far < 0.15, slip = 1 - q;
    // 올려 칠수록 멀리 가지만, 때가 어긋나면 공 밑을 쳐서 높이 떠 버림
    let sa = a * 43 * side + gauss(rnd) * 3, la = 15 + loft * 16 + gauss(rnd) * (sweet ? 5 : 9) + gauss(rnd) * slip * 22 + Math.max(0, loft) * Math.max(0, k - 0.2) * 30;
    if (sa > 45 || sa < -45) return { foul: true, ev: lerp(18, 32, rnd()), la, sa: Math.sign(sa) * Math.max(46.5, Math.abs(sa)), q, early: a < 0 };
    la = clamp(la, -14, 72); const ev = 37.2 * (0.46 + 0.54 * q) * (0.76 + 0.24 * pow) * (sweet ? 1.03 : 0.98) * (1 + gauss(rnd) * 0.025) * (o.boost || 1);
    return { foul: false, ev, la, sa, q, sweet, early: a < 0 };
  }

  // ---------- 날아가기 ----------
  function flight(c, h0 = 0.8) {
    const la = c.la * RAD, sa = c.sa * RAD, P = [], v = [Math.cos(la) * Math.sin(sa) * c.ev, Math.cos(la) * Math.cos(sa) * c.ev, Math.sin(la) * c.ev], p = [0, PLANE, h0], sub = 2, dt = STEP / sub;
    let land = -1, hr = -1, wall = -1, stand = -1, roll = false, top = h0; const n = 60 * 13; P.push(p[0], p[1], p[2]);
    for (let i = 1; i < n; i++) {
      for (let k = 0; k < sub; k++) {
        const a0 = Math.atan2(p[0], p[1]), r0 = Math.hypot(p[0], p[1]); if (stand >= 0) continue;
        if (roll) { const s = Math.hypot(v[0], v[1]), e = Math.max(0, s - (r0 < 30 ? 2.4 : 3.6) * dt); if (s > 0) { v[0] *= e / s; v[1] *= e / s; } p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] = 0.05; }
        else {
          const s = Math.hypot(v[0], v[1], v[2]), q = 1 - DRAG * s * dt; v[0] *= q; v[1] *= q; v[2] = v[2] * q - G * dt; p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
          if (p[2] < 0.05 && (hr < 0 || p[2] < -7)) { if (hr >= 0) { stand = i; continue; } p[2] = 0.05; if (land < 0) land = i; const hard = -v[2]; v[2] = hard * 0.4; v[0] *= 0.74; v[1] *= 0.74; if (v[2] < 0.9) { v[2] = 0; roll = true; } }
        }
        const a = Math.atan2(p[0], p[1]), r = Math.hypot(p[0], p[1]); top = Math.max(top, p[2]);
        if (inPlay(a)) {
          const R = fence(a) - 0.15; if (hr < 0 && r >= R) {
            if (p[2] > PARK.wall && r0 < R) hr = i;
            else if (hr < 0) { const nx = p[0] / r, ny = p[1] / r, d = v[0] * nx + v[1] * ny; if (d > 0) { v[0] -= nx * d * 1.36; v[1] -= ny * d * 1.36; v[0] *= 0.75; v[1] *= 0.75; } p[0] = nx * (R - 0.02); p[1] = ny * (R - 0.02); if (wall < 0) wall = i; }
          }
        } else if (stands(p[0], p[1]) && (p[2] < 6 || r > 75)) { stand = i; }
        if (!inPlay(a0) && r > 90) stand = i;
      }
      P.push(p[0], p[1], p[2]); if (stand >= 0 || (roll && Math.hypot(v[0], v[1]) < 0.05)) break;
    }
    const at = land >= 0 ? land : P.length / 3 - 1, carry = Math.hypot(P[at * 3], P[at * 3 + 1]);
    // 담장이 없었다면 떨어졌을 자리까지의 거리 (홈런 거리)
    let dist = carry; if (hr >= 0) { const j = hr; let x = P[j * 3], y = P[j * 3 + 1], h = P[j * 3 + 2], vx = (P[j * 3] - P[j * 3 - 3]) * 60, vy = (P[j * 3 + 1] - P[j * 3 - 2]) * 60, vh = (P[j * 3 + 2] - P[j * 3 - 1]) * 60; for (let i = 0; i < 900 && h > 0; i++) { const s = Math.hypot(vx, vy, vh), q = 1 - DRAG * s * dt; vx *= q; vy *= q; vh = vh * q - G * dt; x += vx * dt; y += vy * dt; h += vh * dt; } dist = Math.hypot(x, y); }
    return { P, n: P.length / 3, land, hr, wall, stand, dist, carry, top, ...c, pos(t) { const f = clamp(t / STEP, 0, this.n - 1.001), i = Math.floor(f), k = f - i, q = j => P[i * 3 + j] + (P[Math.min(this.n - 1, i + 1) * 3 + j] - P[i * 3 + j]) * k; return { x: q(0), y: q(1), h: q(2) }; } };
  }

  BB.PARK = PARK; BB.BASES = BASES;
  BB.ball = { KINDS, ZONE, PLANE, MISS, STEP, fence, inPlay, stands, pitch, contact, flight, show, gauss, clamp, lerp, RAD };
})();
