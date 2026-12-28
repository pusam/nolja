/* ============================================================
 * 하늘섬 골프 — 규칙과 공 (그림 없이 숫자만. 시험은 이 파일만으로 한 판을 끝까지 돌림)
 *
 *  공      launch(세기, 방향, 채) → 날아가다(맞바람 · 뜨는 힘 · 휨) → 통통 → 굴러서 멈춤. 1/120초씩
 *  골프채  CLUBS 일곱. 세기 1 = 그 채로 갈 수 있는 끝까지. 세기와 거리는 정비례 (막대의 반 = 거리의 반)
 *  Round({ holes, seats [{ cpu -1 사람 | 0~2 실력, help }], kind 'stroke' 타수 · 'near' 가까이 붙이기 · 'pair' 둘이 한 팀, seed })
 *    ph 'intro' 홀 소개 → 'aim' 겨누기 → 'fly' 공이 움직임 → 'rest' 멈춘 자리 보여 주기 → … → 'card' 홀이 끝남 → (다음 홀) → 'over'
 *    turn(각도) 겨누기 · club(±1) 채 바꾸기 · need() 깃발까지 필요한 세기 · hit(세기, 어긋남 -1~1) 치기 · go() 소개나 점수표를 넘김
 *    ev에 일어난 일이 쌓임: open · turn · hit · bounce · leaf 나뭇잎 · trunk 줄기 · gem 수정 나무 · ring 돌고리를 지남 · rock 돌고리에 맞음 · wall 섬 옆구리에 부딪힘 · pin · splash · fall · sand · lip · in · ok · rest · drop · pick · card · over
 *  벌타: 하늘이나 물에 빠지면 한 타 더하고, 빠지기 바로 앞의 땅에서 다시. 한 홀은 파 + 4타까지. 깃발 0.5m 안에 서면 'OK' (한 타 더하고 끝)
 * ============================================================ */
(() => {
  'use strict';
  const GF = window.GF, { hole, clamp, lerp, rng, VOID, WATER, SAND, GREEN, EDGE, TEE, FAIR, ROUGH } = GF, RAD = Math.PI / 180, GRAV = 9.8, STEP = 1 / 120, AIR = 1.22, ROLL = 1.18;   // AIR · ROLL 진짜보다 조금 빨리 감기
  const BALL = { r: 0.055, cup: 0.125, wide: 0.2, ok: 0.5, pole: 2.3 };
  const CLUBS = [   // full 세기 1로 쳤을 때 떨어지는 데까지(m) · up 뜨는 각도 · spin 뜨는 힘과 멈추는 힘
    { id: 'driver', name: '드라이버', full: 190, up: 13, spin: 0.85 }, { id: 'wood', name: '우드', full: 160, up: 15.5, spin: 0.95 }, { id: 'iron5', name: '롱 아이언', full: 130, up: 20, spin: 1.05 }, { id: 'iron8', name: '숏 아이언', full: 100, up: 27, spin: 1.15 },
    { id: 'wedge', name: '웨지', full: 66, up: 38, spin: 1.2 }, { id: 'sand', name: '샌드 웨지', full: 32, up: 52, spin: 1.2 }, { id: 'putter', name: '퍼터', full: 0, up: 0, spin: 0 },
  ], PUTTER = CLUBS.length - 1, REACH = [4, 8, 15, 28, 50];   // REACH 퍼터 막대의 끝(m): 거리에 맞춰 저절로
  // 바닥: roll 구르는 저항 · up 튀는 정도 · keep 튈 때 앞으로 남는 빠르기 · lie 거기서 칠 때 나가는 만큼
  const TURF = []; TURF[VOID] = { roll: 0.2, up: 0, keep: 0, lie: 1 }; TURF[WATER] = { roll: 9, up: 0, keep: 0, lie: 1 }; TURF[SAND] = { roll: 1.3, up: 0.06, keep: 0.22, lie: 0.72 }; TURF[GREEN] = { roll: 0.062, up: 0.26, keep: 0.6, lie: 1 }; TURF[EDGE] = { roll: 0.13, up: 0.26, keep: 0.6, lie: 0.97 }; TURF[TEE] = { roll: 0.14, up: 0.32, keep: 0.68, lie: 1 }; TURF[FAIR] = { roll: 0.14, up: 0.33, keep: 0.68, lie: 1 }; TURF[ROUGH] = { roll: 0.42, up: 0.22, keep: 0.5, lie: 0.86 };
  const LIE = ['하늘', '물', '모래', '그린', '그린 옆', '티', '페어웨이', '풀숲'];
  const TREE = { round: { c: 4.1, r: 2.3, v: 2.1 }, bloom: { c: 3.7, r: 2.4, v: 1.9 }, maple: { c: 4, r: 2.4, v: 2.1 }, pine: { c: 4.6, r: 1.8, v: 3.4 }, palm: { c: 6.1, r: 1.9, v: 0.8 }, crystal: { c: 1.9, r: 0.9, v: 2.1, hard: true } };   // c 잎의 가운데 높이 · r 옆으로 · v 위아래로

  // ---------- 공 ----------
  const KD = 0.0043, KL = 0.0031, KS = 0.0021;   // 공기 저항 · 뜨는 힘 · 옆으로 휘는 힘
  function push(b, wx, wy, dt) {   // 하늘에서 dt초
    const k = clamp(0.4 + (b.h - b.h0) / 22, 0.4, 1.15), rx = b.vx - wx * k, ry = b.vy - wy * k, rz = b.vh, v = Math.hypot(rx, ry, rz) || 1e-6, f = Math.hypot(rx, ry) || 1e-6, L = KL * b.spin * v * v, S = KS * b.curve * v * v;
    // 뜨는 힘: 나아가는 쪽에 수직인 위쪽 · 휘는 힘: 오른쪽(+)
    const ux = -rx * rz / (f * v), uy = -ry * rz / (f * v), uz = f / v, sx = ry / f, sy = -rx / f; b.vx += (-KD * v * rx + L * ux + S * sx) * dt; b.vy += (-KD * v * ry + L * uy + S * sy) * dt; b.vh += (-GRAV - KD * v * rz + L * uz) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.h += b.vh * dt; b.spin *= 1 - 0.1 * dt;
  }
  // 채마다: 세기 → 처음 빠르기 (평평한 땅에 떨어지는 거리가 세기에 정비례하게 미리 풀어 둠)
  const carryOf = (c, v) => { const b = { x: 0, y: 0, h: 0, h0: 0, vx: 0, vy: v * Math.cos(c.up * RAD), vh: v * Math.sin(c.up * RAD), spin: c.spin, curve: 0 }; let n = 0; while (n++ < 900) { push(b, 0, 0, 1 / 60); if (b.h < 0) break; } return b.y; };
  const N = 14; for (const c of CLUBS) { if (!c.full) continue; c.v = [0]; for (let i = 1; i <= N; i++) { const want = c.full * 1.15 * i / N; let a = c.v[i - 1], b = 110; for (let q = 0; q < 16; q++) { const m = (a + b) / 2; if (carryOf(c, m) < want) a = m; else b = m; } c.v[i] = (a + b) / 2; } }
  const speedOf = (c, pow) => { const u = clamp(pow / 1.15, 0, 1) * N, i = Math.min(N - 1, Math.floor(u)), a = c.v[i], b = c.v[i + 1]; return i ? lerp(a, b, u - i) : b * Math.sqrt(u); };
  const dropOf = c => c.up * 1.15 + 22;   // 떨어지는 각도 어림 (오르막 · 내리막 셈에)

  const s2 = [0, 0];
  function launch(H, o, x, y, lie) {   // o { pow, dir(0 = +y, 오른쪽이 +), club, err, reach } → 공
    const c = CLUBS[o.club], h = H.h(x, y), b = { x, y, h, h0: h, vx: 0, vy: 0, vh: 0, spin: c.spin, curve: 0, st: 'fly', t: 0, air: 0, hops: 0, sx: x, sy: y, safe: [x, y], far: 0, top: 0, lie, putt: o.club === PUTTER, was: new Set() }, dir = o.dir + (o.err || 0) * (b.putt ? 1.2 : 2.6) * RAD, sn = Math.sin(dir), cs = Math.cos(dir);
    if (b.putt) { const v = Math.sqrt(2 * TURF[GREEN].roll * GRAV * Math.max(0.02, o.pow * o.reach)); b.vx = sn * v; b.vy = cs * v; b.st = 'roll'; return b; }
    const v = speedOf(c, o.pow * lieOf(o.club, lie)); b.vx = sn * v * Math.cos(c.up * RAD); b.vy = cs * v * Math.cos(c.up * RAD); b.vh = v * Math.sin(c.up * RAD); b.curve = clamp(o.err || 0, -1.6, 1.6); b.h += 0.02; return b;
  }
  const lieOf = (club, lie) => (lie === SAND && CLUBS[club].id === 'sand' ? 0.94 : TURF[lie] ? TURF[lie].lie : 1);

  // 한 걸음 (1/120초). ev(이름, 값들): 일어난 일. 끝나면 b.st = 'stop' | 'in' | 'water' | 'void'
  function tick(H, b, W, ev, dt = STEP) {
    b.t += dt;
    if (b.st === 'fly') {
      const px = b.x, py = b.y; push(b, W[0], W[1], dt); b.air += dt; b.top = Math.max(b.top, b.h - b.h0); if (H.ring && !b.ringed) hoop(H.ring, b, px, py, ev); const s = H.edge(b.x, b.y), g = s > 0 ? -99 : H.h(b.x, b.y);
      if (s > 0) b.out = true; else if (b.out && b.h > g - 0.35) b.out = false; if (b.h < 30 + b.h0 && (s > 0 || !b.out)) woods(H, b, ev);
      if (b.out) { if (b.h < -26) { b.st = 'void'; ev('fall'); } else if (s < -inset(g - b.h)) wall(H, b, px, py, ev); return; }   // out 섬 밖이거나, 건너편 섬의 땅보다 낮은 데 (그대로 두면 절벽을 뚫고 땅 위로 솟아오름)
      if ((b.n = (b.n || 0) + 1) % 6 === 0) safe(H, b); const dx = b.x - H.pin[0], dy = b.y - H.pin[1]; if (!b.poled && b.h < g + BALL.pole && dx * dx + dy * dy < 0.03 && b.hops + b.air > 0.2) { b.poled = true; b.vx *= -0.12; b.vy *= -0.12; b.vh *= 0.3; b.spin = b.curve = 0; ev('pin'); }   // 깃대에 탁
      if (b.h > g) return; b.h = g; const on = H.on(b.x, b.y), T = TURF[on]; if (on === WATER) { b.st = 'water'; ev('splash'); return; } H.slope(b.x, b.y, s2); const l = Math.hypot(s2[0], s2[1], 1), nx = -s2[0] / l, ny = -s2[1] / l, nz = 1 / l, vn = b.vx * nx + b.vy * ny + b.vh * nz; if (vn > 0) { b.h = g + 0.001; return; }
      const hard = -vn, up = T.up * clamp(1.12 - hard / 60, 0.55, 1.1), back = b.hops ? 0 : clamp((b.spin - 0.8) * 0.55, 0, 0.26) * clamp(hard / 16, 0, 1) * (on === GREEN || on === EDGE ? 1 : 0.5), flat = Math.hypot(b.vx, b.vy), keep = Math.max(0.12, T.keep * (1 - 0.62 * hard / Math.hypot(hard, flat)) - back); b.hops++;
      const tx = b.vx - vn * nx, ty = b.vy - vn * ny, tz = b.vh - vn * nz; b.vx = tx * keep + hard * up * nx; b.vy = ty * keep + hard * up * ny; b.vh = tz * keep + hard * up * nz; b.spin *= 0.3; b.curve *= 0.2; ev(on === SAND ? 'sand' : 'bounce', on, hard); if (hard * up < 0.75) { b.st = 'roll'; b.vh = 0; } else b.h = g + 0.002; return;
    }
    if (b.st !== 'roll') return; if (H.edge(b.x, b.y) > 0) { b.st = 'fly'; b.h0 = b.h; b.spin = b.curve = 0; b.vh = 0; b.off = true; return; }   // 섬 끝에서 굴러떨어짐
    const on = H.on(b.x, b.y), T = TURF[on]; if (on === WATER) { b.st = 'water'; ev('splash'); return; } if ((b.n = (b.n || 0) + 1) % 6 === 0) safe(H, b); H.slope(b.x, b.y, s2); let v = Math.hypot(b.vx, b.vy); const gx = -GRAV * s2[0], gy = -GRAV * s2[1], steep = Math.hypot(s2[0], s2[1]);
    if (v < 0.09 && steep < T.roll * 1.15 || b.t > 40) { b.vx = b.vy = 0; b.st = 'stop'; return; } const dec = T.roll * GRAV * (b.putt ? 1 : 1 + 0.32 * Math.max(0, v - 1.5)) * dt, k = v > dec ? 1 - dec / v : 0; b.vx = b.vx * k + gx * dt * 0.9; b.vy = b.vy * k + gy * dt * 0.9; b.x += b.vx * dt; b.y += b.vy * dt; if (on > EDGE && b.n & 1) woods(H, b, ev, true); const g = H.h(b.x, b.y), vh = (g - b.h) / dt; b.h = g; v = Math.hypot(b.vx, b.vy);
    if (vh > 3.2) { b.vx *= 0.9; b.vy *= 0.9; } const dx = b.x - H.pin[0], dy = b.y - H.pin[1], d = Math.hypot(dx, dy), R = b.easy ? BALL.wide : BALL.cup;
    if (d < R) { const lim = (b.easy ? 4.2 : 3.1) * Math.sqrt(1 - d * d / (R * R) * 0.8); if (v < lim) { b.st = 'in'; b.x = H.pin[0]; b.y = H.pin[1]; ev('in'); } else if (!b.lipped) { b.lipped = true; const side = (dx * b.vy - dy * b.vx) / (d * v || 1), a = side * 0.55; const c = Math.cos(a), s = Math.sin(a), x = b.vx * c + b.vy * s, y = -b.vx * s + b.vy * c; b.vx = x * 0.62; b.vy = y * 0.62; ev('lip'); } } else if (d > R * 3) b.lipped = false;
  }
  // 섬 옆구리: 아래로 갈수록 안으로 좁아짐 [땅에서 내려온 깊이, 안으로 들어간 만큼] (land.js cliff와 같은 모양)
  const RIM = [[0, 0.25], [3.4, 0.35], [6.5, 2.2], [11, 2.4], [16, 6], [24, 8], [36, 15]], inset = d => { for (let i = 1; i < RIM.length; i++) if (d < RIM[i][0]) return lerp(RIM[i - 1][1], RIM[i][1], clamp((d - RIM[i - 1][0]) / (RIM[i][0] - RIM[i - 1][0]), 0, 1)); return 15; };
  function wall(H, b, px, py, ev) {   // 부딪히면 튕겨 나와 그대로 떨어짐
    const E = 0.6, gx = H.edge(b.x + E, b.y) - H.edge(b.x - E, b.y), gy = H.edge(b.x, b.y + E) - H.edge(b.x, b.y - E), l = Math.hypot(gx, gy) || 1, nx = gx / l, ny = gy / l, q = b.vx * nx + b.vy * ny; if (q >= 0) return; b.x = px; b.y = py; b.vx = (b.vx - 1.45 * q * nx) * 0.6; b.vy = (b.vy - 1.45 * q * ny) * 0.6; b.vh *= 0.7; b.spin = b.curve = 0; if (!b.hurt) { b.hurt = true; ev('wall', -q); }
  }
  const safe = (H, b) => { if (b.st === 'roll' || b.st === 'fly') { const o = H.on(b.x, b.y); if (o > WATER && o !== SAND && H.edge(b.x, b.y) < -2.5 && H.pond(b.x, b.y) > 1.2) { b.safe[0] = b.x; b.safe[1] = b.y; } } };   // 마지막으로 지나온 괜찮은 땅
  function hoop(Q, b, px, py, ev) {   // 돌고리: 고리 면을 가로지른 자리가 구멍 안이면 지나감, 돌이면 튕김
    const c = Math.cos(Q.dir), s = Math.sin(Q.dir), a = (py - Q.y) * c - (px - Q.x) * s, d = (b.y - Q.y) * c - (b.x - Q.x) * s; if (a * d > 0 || a === d) return; const r = Math.hypot((b.x - Q.x) * c + (b.y - Q.y) * s, b.h - Q.h); if (r > Q.R + Q.wide) return;
    b.ringed = true; if (r < Q.R - Q.wide) ev('ring'); else { b.vx *= -0.3; b.vy *= -0.3; b.vh *= 0.4; b.spin = b.curve = 0; ev('rock'); }
  }
  function woods(H, b, ev, low) {   // low 구르는 공: 줄기와 수정에만 부딪힘 (살살 기댄 것은 소리 없이)
    for (const t of H.trees) {
      const dx = b.x - t.x, dy = b.y - t.y; if (dx > 3.5 || dx < -3.5 || dy > 3.5 || dy < -3.5) continue; const K = TREE[t.kind], up = b.h - t.h, d = Math.hypot(dx, dy) || 1e-3, r = d / (K.r * t.s), v = (up - K.c * t.s) / (K.v * t.s);
      if (!K.hard && d < 0.3 * t.s && up < K.c * t.s) { const nx = dx / d, ny = dy / d, q = b.vx * nx + b.vy * ny; if (q < 0) { b.vx = (b.vx - 1.5 * q * nx) * 0.55; b.vy = (b.vy - 1.5 * q * ny) * 0.55; b.x = t.x + nx * 0.31 * t.s; b.y = t.y + ny * 0.31 * t.s; if (!low || q < -0.6) ev('trunk', t); } continue; }
      if (low && !K.hard || r * r + v * v > 1 || b.was.has(t)) continue; b.was.add(t); if (K.hard) { const nx = dx / d, ny = dy / d, q = b.vx * nx + b.vy * ny; if (q < 0) { b.vx = (b.vx - 1.7 * q * nx) * 0.7; b.vy = (b.vy - 1.7 * q * ny) * 0.7; } if (!low) b.vh = Math.abs(b.vh) * 0.4 + 2; if (!low || q < -0.6) ev('gem', t); } else { const a = Math.sin(t.x * 12.9 + t.y * 78.2 + b.t * 3) * 0.7, c = Math.cos(a), s = Math.sin(a), x = b.vx * c + b.vy * s, y = -b.vx * s + b.vy * c; b.vx = x * 0.36; b.vy = y * 0.36; b.vh *= 0.36; b.spin *= 0.3; b.curve = 0; ev('leaf', t); }
    }
  }
  const mute = () => {}, sim = (H, b, W, most = 2600) => { let n = 0; while (n++ < most && (b.st === 'fly' || b.st === 'roll')) tick(H, b, W, mute); return b; };

  // ---------- 겨누기: 어디로 · 무슨 채 · 얼마나 ----------
  const dirTo = (x, y, tx, ty) => Math.atan2(tx - x, ty - y), wrap = a => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
  // 떨어진 뒤 굴러가는 몫 (채와 바닥에 따라, 떨어지는 거리의 몇 배 + m)
  const runOut = (c, d, on) => (on === GREEN || on === EDGE ? [0.05, 0.05, 0.045, 0.035, 0.03, 0.05][c] * d + [6.5, 6, 4.6, 3, 2.2, 1.2][c] : on === ROUGH ? 2.2 : on === SAND ? 0.4 : [0.06, 0.055, 0.05, 0.04, 0.045, 0.06][c] * d + [5.5, 5, 4, 2.6, 2, 1][c]);
  const most = (c, lie) => CLUBS[c].full * lieOf(c, lie);
  const drag = (H, x, y, tx, ty, d) => { const n = clamp(Math.ceil(d / 0.8), 4, 60); let s = 0; for (let i = 0; i < n; i++) s += Math.min(1.3, TURF[H.on(lerp(x, tx, (i + 0.5) / n), lerp(y, ty, (i + 0.5) / n))].roll); return s / n / TURF[GREEN].roll; };   // 그린 밖에서 퍼터로: 가는 길이 그린보다 몇 배 뻑뻑한가
  // 목표(tx, ty)까지 그 채로 필요한 세기
  function powerFor(H, x, y, lie, c, tx, ty) {
    const d = Math.hypot(tx - x, ty - y), dh = H.h(tx, ty) - H.h(x, y); if (c === PUTTER) return Math.max(0.05, d * (lie === GREEN ? 1 : drag(H, x, y, tx, ty, d)) + dh / TURF[GREEN].roll * 0.92);   // 퍼터는 '평평하면 몇 m짜리'로 돌려줌
    const on = H.on(tx, ty), k = 1 / Math.tan(dropOf(CLUBS[c]) * RAD); let p = d; for (let i = 0; i < 3; i++) p = d + dh * k - runOut(c, Math.max(4, p), on || FAIR); return Math.max(0.04, p / most(c, lie));
  }
  function clubFor(H, x, y, lie, tx, ty) {   // 넉넉한 채 가운데 가장 짧은 것 (세기 0.55~0.97)
    if (lie === GREEN) return PUTTER; for (let c = PUTTER - 1; c > 0; c--) if (powerFor(H, x, y, lie, c, tx, ty) <= 0.97) return c; return lie === TEE ? 0 : lie === SAND ? 3 : 1;
  }
  const reachFor = d => REACH.find(r => r >= d * 1.28) || REACH[REACH.length - 1];
  // 처음 겨눌 곳: 깃발이 닿으면 깃발, 멀면 닿는 데까지의 페어웨이 가운데
  function aimAt(H, x, y, lie) {
    const best = lie === TEE ? 0 : 1, far = (most(best, lie) + 9) * (lie === TEE ? 0.94 : 0.92), d = Math.hypot(H.pin[0] - x, H.pin[1] - y); if (d <= far || lie === GREEN) return [H.pin[0], H.pin[1]];
    let win = null, top = -1e9; for (const l of H.legs) for (const s of l) for (let i = 0; i <= 8; i++) { const u = lerp(s[0], s[2], i / 8), v = lerp(s[1], s[3], i / 8), q = Math.hypot(u - x, v - y); if (q > far || q < 12 || H.on(u, v) !== FAIR) continue; const left = Math.hypot(H.pin[0] - u, H.pin[1] - v), sc = -left - (H.pond(u, v) < 7 ? 30 : 0) - (H.edge(u, v) > -9 ? 25 : 0); if (sc > top) { top = sc; win = [u, v]; } }
    return win || [x + (H.pin[0] - x) / d * far * 0.8, y + (H.pin[1] - y) / d * far * 0.8];
  }
  // 그 자리에서 앞으로 몇 타쯤 (컴퓨터와 '한 팀'이 더 좋은 공을 고를 때)
  function worth(H, x, y, on) { const d = Math.hypot(H.pin[0] - x, H.pin[1] - y); if (on === undefined) on = H.on(x, y); if (on <= WATER) return 9; if (on === GREEN) return 1 + clamp((d - 0.6) / 7, 0, 1) * 0.8 + clamp((d - 7) / 30, 0, 1) * 0.5; return 2.05 + d / 190 + (on === ROUGH ? 0.22 : on === SAND ? 0.5 : on === EDGE ? -0.1 : 0) + (d > 200 ? 0.2 : 0); }

  // ---------- 한 판 ----------
  const SPOTS = [[0, 0, 0], [1, 0, 0], [4, 0, 0], [2, 1, 118], [5, 17, 112], [8, 5, 276], [7, -4, 150], [6, 5, 158]];   // 가까이 붙이기: [홀, 치는 자리]
  class Round {
    constructor(o) {
      this.kind = o.kind || 'stroke'; this.seats = o.seats; this.r = rng(o.seed === undefined ? Math.floor(Math.random() * 1e9) : o.seed); this.ev = []; this.ph = 'intro'; this.t = 0; this.i = -1; this.fast = 1;
      this.list = this.kind === 'near' ? this.shuffle(SPOTS.slice()).slice(0, o.shots || 3) : o.holes.map(h => [h, 0, 0]); this.teams = this.kind === 'pair' ? 1 : this.seats.length; this.card = Array.from({ length: this.teams }, () => []); this.next();
    }
    shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
    say(k, o) { this.ev.push(Object.assign({ k }, o)); }
    next() {   // 다음 홀
      this.i++; if (this.i >= this.list.length) { this.finish(); return; } const [n, x, y] = this.list[this.i], H = this.H = hole(n), a = this.r() * Math.PI * 2, w = lerp(H.wind[0], H.wind[1], this.r()); this.start = [x, y]; this.wind = [Math.sin(a) * w, Math.cos(a) * w]; this.windPow = w; this.windDir = a;
      const lie = x || y ? H.on(x, y) : TEE; this.p = this.seats.map((s, i) => ({ i, x, y, lie, n: 0, done: false, out: false, d: 0, first: true })); this.order = this.p.map(q => q.i); if (this.i && this.kind !== 'pair') { const last = this.card.map(c => c[this.i - 1]); this.order.sort((p, q) => last[p] - last[q] || p - q); }
      this.par = H.par; this.to('intro'); this.say('open', { hole: n, i: this.i }); this.ball = null;
    }
    to(ph) { this.ph = ph; this.t = 0; }
    get cap() { return this.par + 4; } get cur() { return this.p[this.who]; } get last() { return this.i >= this.list.length - 1; }
    dist(q) { return Math.hypot(this.H.pin[0] - q.x, this.H.pin[1] - q.y); }
    go() { if (this.ph === 'intro') this.pickTurn(); else if (this.ph === 'card') this.next(); else if (this.ph === 'rest' && this.t > 0.5) this.t = 9; }
    pickTurn() {   // 누가 칠 차례: 아직 안 친 사람 먼저, 그다음은 깃발에서 먼 사람부터
      const left = this.order.filter(i => !this.p[i].done); if (!left.length) { this.close(); return; }
      if (this.kind === 'pair') { this.who = this.pairNext === undefined ? this.order[(this.i + (this.p[0].n || 0)) % this.p.length] : this.pairNext; } else { const fresh = left.filter(i => !this.p[i].n); this.who = fresh.length ? fresh[0] : left.reduce((a, b) => (this.dist(this.p[b]) > this.dist(this.p[a]) + 0.02 ? b : a)); }
      this.ready(); this.to('aim'); this.say('turn', { p: this.who });
    }
    ready() {   // 겨눌 곳과 채를 저절로
      const q = this.cur, H = this.H, T = this.target = this.kind === 'near' ? H.pin.slice() : aimAt(H, q.x, q.y, q.lie); this.easy = !!this.seats[this.who].help; this.clubNo = clubFor(H, q.x, q.y, q.lie, T[0], T[1]); this.dir = this.base = dirTo(q.x, q.y, T[0], T[1]); this.line = null;
      if (this.clubNo === PUTTER) { const k = this.easy ? 1 : clamp(1.4 - this.dist(q) / 4, 0, 1); if (k > 0) { const r = this.look(this.easy); if (this.easy) this.line = r; if (this.easy || r.miss < 0) this.dir = this.base = this.dir + wrap(r.dir - this.dir) * k; } } this.aimed();   // 퍼팅: 가까우면(1.6m까지) 기울기만큼 알아서 겨눠 주고, 멀수록 사람이 읽음. 아이 도움은 늘
    }
    look(easy) { const q = this.cur, k = `${this.i} ${q.x} ${q.y} ${!!easy}`; if (!this.seen || this.seen.k !== k) this.seen = { k, r: readPutt(this.H, q.x, q.y, !!easy) }; return this.seen.r; }   // 퍼팅 길 읽기 (느린 셈이라 같은 자리에서는 한 번만)
    aimed() {   // 겨눈 쪽이나 채가 바뀐 뒤: 필요한 세기와 노리는 점
      const q = this.cur, H = this.H, d = Math.hypot(this.target[0] - q.x, this.target[1] - q.y), tx = q.x + Math.sin(this.dir) * d, ty = q.y + Math.cos(this.dir) * d, c = this.clubNo, goal = H.edge(tx, ty) < 0 ? [tx, ty] : this.target; let p = powerFor(H, q.x, q.y, q.lie, c, goal[0], goal[1]);
      if (c === PUTTER) { if (this.line) p = this.line.d; else p += Math.min(0.35, 0.12 + p * 0.1); this.reach = reachFor(p); p /= this.reach; } else this.reach = most(c, q.lie); this.goal = goal; this.want = p; this.mark = clamp(p, 0.04, 1.04);
    }
    turn(a) { if (this.ph !== 'aim') return; this.dir = wrap(this.dir + a); this.aimed(); }
    club(d) { if (this.ph !== 'aim') return false; const q = this.cur, lo = q.lie === TEE ? 0 : 1; let c = clamp(this.clubNo + d, lo, q.lie === GREEN || q.lie === EDGE || q.lie === FAIR ? PUTTER : PUTTER - 1); if (q.lie === GREEN) c = PUTTER; if (c === this.clubNo) return false; this.clubNo = c; this.line = null; this.aimed(); return true; }
    near(pow) { const d = pow - this.mark, k = clamp((Math.abs(d) - 0.08) / 0.3, 0, 1); return this.mark + d * (0.5 + 0.5 * k * k * (3 - 2 * k)); }   // 조이콘: 팔로는 세기를 딱 맞추기 어려워서, '이만큼' 표시 가까이로 치면 어긋난 것을 반으로 줄여 줌 (일부러 세게 · 살살 치는 건 그대로)
    hit(pow, err = 0) {   // 공을 침. 세기 0.03~1.15
      if (this.ph !== 'aim') return false; const q = this.cur, putt = this.clubNo === PUTTER; pow = clamp(pow, 0.03, 1.15); let e = clamp(err, -1, 1); const raw = pow; if (!putt) { pow *= 1 + (this.r() + this.r() - 1) * 0.022; e += (this.r() + this.r() - 1) * 0.1; }   // 사람 손이니까 아주 조금은 늘 다름
      if (this.easy) { e *= 0.2; const gap = pow - this.mark; if (Math.abs(gap) < 0.34) pow = this.mark + gap * (putt ? 0.16 : 0.24); } else if (pow > 1.02 && !putt) e += (Math.abs(e) > 0.08 ? Math.sign(e) : this.r() < 0.5 ? -1 : 1) * (pow - 1) * 3.4;   // 너무 세게 치면 휨
      if (q.lie === ROUGH && !this.easy) { pow *= 1 + (this.r() - 0.5) * 0.1; e += (this.r() - 0.5) * 0.24; } this.undo = [q.x, q.y, q.lie, q.n]; q.n++; this.ball = launch(this.H, { pow, dir: this.dir, club: this.clubNo, err: e, reach: this.reach }, q.x, q.y, q.lie); this.ball.easy = this.easy; this.ball.dist0 = this.dist(q); this.fast = 1; q.first = false;
      this.to('fly'); this.say('hit', { p: this.who, pow, raw, err: e, club: this.clubNo, putt, far: Math.abs(this.want - raw), lie: q.lie }); return true;
    }
    step(dt) {
      this.t += dt; if (this.ph === 'fly') {
        const b = this.ball; this.left = (this.left || 0) + dt * (b.st === 'roll' ? ROLL : AIR) * this.fast; let n = 0; while (this.left > STEP && n++ < 90) { this.left -= STEP; tick(this.H, b, this.wind, (k, a, c) => this.say(k, { a, c, x: b.x, y: b.y, h: b.h })); if (b.st !== 'fly' && b.st !== 'roll') { this.left = 0; this.landed(); break; } }
      } else if (this.ph === 'rest' && this.t > this.wait) this.after();
    }
    landed() {   // 공이 멈췄거나 빠졌음
      const b = this.ball, q = this.cur, H = this.H, near = this.kind === 'near'; let res = 'rest'; b.far = Math.hypot(b.x - b.sx, b.y - b.sy);
      if (b.st === 'in') { q.done = true; q.x = b.x; q.y = b.y; q.d = 0; res = 'in'; } else if (b.st === 'water' || b.st === 'void') { res = b.st; if (near) { q.d = 40; q.out = res; } else { q.n++; q.pen = (q.pen || 0) + 1; const s = this.backUp(b); q.x = s[0]; q.y = s[1]; q.lie = H.on(s[0], s[1]) === TEE ? TEE : H.on(s[0], s[1]); } } else { q.x = b.x; q.y = b.y; q.lie = H.on(b.x, b.y); q.d = this.dist(q); }
      let ok = false; if (near) { q.done = true; if (res === 'rest') q.d = this.dist(q); } else if (!q.done && res === 'rest' && q.d < BALL.ok) { q.n = Math.min(this.cap, q.n + 1); q.done = ok = true; } if (!near && !q.done && this.kind !== 'pair' && q.n >= this.cap) { q.n = this.cap; q.done = q.pick = true; }
      this.res = { k: res, ok, pick: !!q.pick, p: this.who, d: q.d, lie: q.lie, far: b.far, n: q.n }; this.wait = res === 'in' ? 3 : ok ? 2.2 : res === 'rest' ? 1.9 : 2.7; this.to('rest'); if (res === 'rest') this.say('rest', this.res); if (ok) this.say('ok', { p: this.who }); if (q.pick) this.say('pick', { p: this.who }); if (res === 'water' || res === 'void') this.say('drop', { p: this.who, x: q.x, y: q.y });
    }
    backUp(b) {   // 빠지기 바로 앞의 땅: 온 길로 조금 물러나 모래와 나무를 피함
      const H = this.H; let [x, y] = b.safe; const dx = b.sx - x, dy = b.sy - y, L = Math.hypot(dx, dy) || 1; for (let i = 0; i < 40; i++) { const u = x + dx / L * i, v = y + dy / L * i; if (i > L) break; const o = H.on(u, v); if (o > SAND && H.edge(u, v) < -3.5 && H.pond(u, v) > 2 && !H.trees.some(t => Math.hypot(t.x - u, t.y - v) < 1.6)) return [u, v]; } return [b.sx, b.sy];
    }
    after() {   // 다음은?
      if (this.kind === 'pair') {
        if (this.half === undefined) { this.half = this.who; const q = this.cur; this.keep = { x: q.x, y: q.y, lie: q.lie, done: q.done, n: q.n, d: q.d, who: q.i }; const o = this.p[1 - this.half]; if (q.done && this.res.k === 'in') { this.merge(this.keep); return; } [o.x, o.y, o.lie, o.n] = this.undo; o.done = false; this.pairNext = o.i; this.pickTurn(); return; }
        const a = this.keep, q = this.cur, b = { x: q.x, y: q.y, lie: q.lie, done: q.done, n: q.n, d: q.d, who: q.i }, val = s => s.n + (s.done ? 0 : worth(this.H, s.x, s.y, s.lie)); this.merge(val(b) < val(a) - 1e-6 ? b : a); return;
      }
      this.pickTurn();
    }
    merge(s) { this.half = undefined; this.pairNext = undefined; this.best = s.who; for (const q of this.p) { q.x = s.x; q.y = s.y; q.lie = s.lie; q.n = s.n; q.done = s.done; q.d = s.d; if (!q.done && q.n >= this.cap) { q.n = this.cap; q.done = q.pick = true; } } this.say('best', { p: s.who, done: s.done }); if (this.p[0].done) this.close(); else { this.pairLead = this.p[0].n % 2; this.pairNext = undefined; this.pickTurn(); } }
    close() {   // 홀이 끝남
      for (let i = 0; i < this.teams; i++) this.card[i].push(this.kind === 'near' ? Math.round(Math.min(40, this.p[i].d) * 100) / 100 : this.p[i].n); this.to('card'); this.say('card', { i: this.i });
    }
    total(i) { return this.card[i].reduce((a, b) => a + b, 0); } parSoFar() { return this.list.slice(0, this.card[0].length).reduce((s, l) => s + hole(l[0]).par, 0); }
    finish() { const T = this.card.map((_, i) => this.total(i)), m = Math.min(...T), w = T.map((v, i) => i).filter(i => T[i] < m + 1e-6); this.win = w.length === 1 ? w[0] : -1; this.to('over'); this.say('over', { win: this.win }); }
  }

  // ---------- 퍼팅 길 읽기: 어느 쪽으로 얼마나 치면 들어가나 ----------
  function readPutt(H, x, y, easy, fine = false) {   // fine이 아니면 거의 맞을 때까지는 성긴 걸음으로 (TV에서 화면이 안 멈칫하게), 마지막은 진짜 걸음으로 확인
    const D = Math.hypot(H.pin[0] - x, H.pin[1] - y), d0 = dirTo(x, y, H.pin[0], H.pin[1]); let dir = d0, d = powerFor(H, x, y, GREEN, PUTTER, H.pin[0], H.pin[1]) + 0.35, best = null;
    for (let i = 0; i < 14; i++) {   // 굴려 보고 빗나간 만큼 고쳐서 다시
      const dt = fine ? STEP : STEP * 3, b = launch(H, { pow: 1, dir, club: PUTTER, err: 0, reach: d }, x, y, GREEN), path = [[x, y]]; b.easy = easy; let n = 0, miss = 1e9, side = 0; while (n++ < 2400 && b.st === 'roll') { tick(H, b, [0, 0], mute, dt); if (n % 12 === 0) path.push([b.x, b.y]); const dx = b.x - H.pin[0], dy = b.y - H.pin[1], q = Math.hypot(dx, dy); if (q < miss) { miss = q; side = dx * Math.cos(d0) - dy * Math.sin(d0); } }
      if (!fine) { if (b.st === 'in' || miss < 0.25) fine = true; if (b.st === 'in') continue; } else { if (!best || (b.st === 'in' ? -1 : miss) < best.miss) best = { dir, d, miss: b.st === 'in' ? -1 : miss, path }; if (b.st === 'in') break; } const along = (b.x - x) * Math.sin(d0) + (b.y - y) * Math.cos(d0); dir -= clamp(side / Math.max(D, 1), -0.2, 0.2) * 0.9; if (along < D + 0.2) d += Math.max(0.1, (D + 0.4 - along) * 0.7); else if (along > D + 1.4) d -= (along - D - 0.7) * 0.35;
    }
    return best || readPutt(H, x, y, easy, true);
  }

  // ---------- 컴퓨터: 몇 가지를 머릿속으로 쳐 보고 고름 (한 번에 하나씩, 화면이 안 멈추게) ----------
  const SKILL = [{ pow: 0.2, dir: 6.2, err: 0.8, putt: 0.42, read: 0.15 }, { pow: 0.1, dir: 3.2, err: 0.5, putt: 0.21, read: 0.6 }, { pow: 0.042, dir: 1.4, err: 0.2, putt: 0.09, read: 0.95 }];
  class Brain {   // think()를 부를 때마다 하나씩 더 생각하고, 다 되면 { dir, club, pow, err }
    constructor(R, lv) { this.R = R; this.K = SKILL[lv]; this.n = 0; this.best = null; const q = R.cur; this.q = q; this.putt = R.clubNo === PUTTER; }
    think() {
      const R = this.R, H = R.H, q = this.q; if (this.putt) { const r = R.look(false), k = this.K, z = this.bell(), D = Math.hypot(H.pin[0] - q.x, H.pin[1] - q.y), flat = dirTo(q.x, q.y, H.pin[0], H.pin[1]); return { dir: flat + wrap(r.dir - flat) * k.read + this.bell() * k.dir * RAD * 0.42, club: PUTTER, d: r.d * (1 + z * k.putt) + 0.1 * D * 0, err: 0 }; }
      const far = R.dist(q) > most(q.lie === TEE ? 0 : 1, q.lie) + 12, c = R.clubNo + (far ? 0 : (this.n >> 1) % 2 ? -1 : 0), club = clamp(c, q.lie === TEE ? 0 : 1, PUTTER - 1), side = ((this.n % 5) - 2) * (far ? 3.2 : 1.6) * RAD, p0 = club === R.clubNo ? R.mark : clamp(powerFor(H, q.x, q.y, q.lie, club, R.target[0], R.target[1]), 0.06, 1), pow = clamp(p0 * [1, 0.94, 1.05, 0.9][this.n % 4], 0.06, 1), dir = R.base + side;
      const b = sim(H, launch(H, { pow, dir, club, err: 0 }, q.x, q.y, q.lie), R.wind), v = b.st === 'in' ? 0 : b.st === 'stop' ? worth(H, b.x, b.y) : 3.4 + R.dist(q) / 190, risk = b.st === 'stop' ? Math.max(0, 5 + H.edge(b.x, b.y)) * 0.05 + Math.max(0, 3 - H.pond(b.x, b.y)) * 0.05 : 0; if (!this.best || v + risk < this.best.v) this.best = { v: v + risk, dir, club, pow }; if (++this.n < 12) return null;
      const k = this.K, a = this.best; return { dir: a.dir + this.bell() * k.dir * RAD, club: a.club, pow: clamp(a.pow * (1 + this.bell() * k.pow), 0.05, 1.05), err: clamp(this.bell() * k.err, -1, 1) };
    }
    bell() { const r = this.R.r; return (r() + r() + r() - 1.5) / 0.75 * 0.62; }
  }
  Object.assign(GF, { BALL, CLUBS, PUTTER, TURF, LIE, TREE, SPOTS, Round, Brain, launch, tick, sim, powerFor, clubFor, reachFor, aimAt, worth, readPutt, speedOf, carryOf, lieOf, dirTo, wrap, RAD, STEP });
})();
