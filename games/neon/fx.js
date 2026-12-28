/* ============================================================
 * 네온 드리프트 — 불꽃 · 연기 · 빛줄기 (보이는 것만. 달리기에는 영향 없음)
 *
 *  clear()            코스나 경기가 바뀔 때
 *  event(e, 차)       drive.js가 알려 준 일 하나 → 불꽃
 *  tick(dt, 차들)     배기구 불길 · 드리프트 연기와 불꽃 · 물보라 · 앞차 바람 줄기 · 미등 빛줄기를 움직여 그림판(scene.js의 add · smoke · trails)에 넣음
 *                     모든 차를 S.place로 놓은 다음에 부름
 *  party(번호)        결승선 축하: 꽃가루와 폭죽 · rain(번호, dt, 폭죽) 결과 화면에서 계속 · 차 위에 트로피가 떠 있으면(S.prizeAt) 둘레에 빛무리와 반짝임
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, S = ND.scene, MAX = 560;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a);
  // 조각 하나: 자리 셋 · 빠르기 셋 · 나이 · 수명 · 크기 · 커지는 빠르기 · 색 셋 · 진하기 · 느려짐 · 떨어짐 · 꼬리 길이 · 종류(1 빛 · 0 연기) · 바닥 높이
  const N = 19, D = new Float32Array(MAX * N); let n = 0;
  const wet = { city: [0.55, 0.50, 0.75, 0.10], coast: [0.75, 0.48, 0.42, 0.05], aurora: [0.72, 0.84, 1.0, 0.16], hanok: [0.62, 0.60, 0.82, 0.07], lava: [0.62, 0.34, 0.26, 0.09], orbit: [0.60, 0.62, 1.0, 0.07] };   // 바퀴 뒤로 날리는 것: 물보라 · 먼지 · 눈가루 · 재 · 별가루
  const own = [];   // 차마다: 아직 못 낸 조각 수 · 지금 부스트가 니트로인가
  const mem = i => own[i] || (own[i] = { smoke: 0, spark: 0, spray: 0, hot: 0, scrape: 0, side: 0, wind: 0 });

  function put(light, x, y, z, vx, vy, vz, ttl, size, grow, c, a, drag = 1, grav = 0, tail = 0, floor = -9999) {
    if (n >= MAX) return; const o = n++ * N;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = vx; D[o + 4] = vy; D[o + 5] = vz; D[o + 6] = 0; D[o + 7] = ttl; D[o + 8] = size; D[o + 9] = grow; D[o + 10] = c[0]; D[o + 11] = c[1]; D[o + 12] = c[2]; D[o + 13] = a; D[o + 14] = drag; D[o + 15] = grav; D[o + 16] = tail; D[o + 17] = light; D[o + 18] = floor;
  }
  const BLUE = [0.25, 0.65, 1], HOT = [1, 0.55, 0.14], PINK = [1, 0.25, 0.7], WHITE = [0.9, 0.95, 1], GOLD = [1, 0.82, 0.35], WIND = [0.62, 0.86, 1];
  const PARTY = [[1, 0.25, 0.45], [1, 0.8, 0.2], [0.2, 0.95, 0.75], [0.35, 0.6, 1], [0.85, 0.4, 1], [1, 1, 1]];
  // 차 안의 자리(x 오른쪽 · y 위 · z 뒤)에서 k개, 차와 같이 움직이다 흩어짐. push 차 빠르기를 따라가는 만큼
  function burst(c, d, k, x, y, z, col, o) {
    const p = S.local(c, x, y, z), v = d.v * (o.push === undefined ? 0.7 : o.push), sp = o.sp || 5;
    for (let i = 0; i < k; i++) { const r = () => (Math.random() - 0.5) * 2 * sp, q = o.dir || 0, u = Math.abs(r()) * (o.up === undefined ? 0.7 : o.up); put(1, p[0], p[1], p[2], c.F[0] * v + r() + c.X[0] * q, c.F[1] * v + u + 0.5, c.F[2] * v + r() + c.X[2] * q, rnd(0.25, 0.6) * (o.ttl || 1), rnd(0.05, 0.11) * (o.size || 1), 0, Array.isArray(col[0]) ? col[i % col.length] : col, 1, 1.2, 14, 0.035); }
  }

  function event(e, d) {
    const c = S.cars[d.i]; if (!c || !c.st) return; const m = mem(d.i), few = S.lite ? 0.5 : 1;
    if (e.k === 'nitro') { m.hot = 1; burst(c, d, 16 * few, 0, 0.45, c.model.len / 2, [BLUE, WHITE, c.neon], { sp: 6, push: 0.55 }); }
    else if (e.k === 'mini') { m.hot = 0; burst(c, d, (e.p > 1 ? 16 : 9) * few, 0, 0.3, c.model.len / 2, e.p > 1 ? [HOT, PINK] : [BLUE, WHITE], { sp: 5, push: 0.6 }); }
    else if (e.k === 'pad') { m.hot = 0; burst(c, d, 14 * few, 0, 0.15, 0, [[0.2, 1, 0.9], [0.5, 0.7, 1]], { sp: 5, push: 0.8 }); }
    else if (e.k === 'wall') { const sd = Math.sign(d.d); m.side = sd; burst(c, d, clamp(8 + e.p * 2.4, 8, 30) * few, sd * 1.02, 0.4, -0.6, [HOT, GOLD, WHITE], { sp: 4 + e.p * 0.35, push: 0.65, dir: -sd * 4 }); }
    else if (e.k === 'scrape') { m.scrape = 0.12; m.side = Math.sign(d.d); }
    else if (e.k === 'bump') { const o = S.cars[e.o], q = o ? clamp((o.P[0] - c.P[0]) * c.X[0] + (o.P[2] - c.P[2]) * c.X[2], -1, 1) : 0; if (e.i < e.o || !o) burst(c, d, clamp(5 + e.p, 5, 14) * few, q, 0.5, 0, [GOLD, WHITE], { sp: 4, push: 0.8 }); }
    else if (e.k === 'burn') { const star = e.o === 'star'; burst(c, d, 30 * few, 0, 0.3, -c.model.len / 2, star ? [GOLD, BLUE, PINK, WHITE] : [HOT, GOLD, HOT], { sp: 9, push: 0.45, up: 1.1, ttl: 1.5, size: 1.5 }); for (let i = 0; i < 12 * few; i++) smoke(c, S.local(c, rnd(-1, 1), 0.3, rnd(-2, 2)), d.v * 0.4, 0.7, 0.5, 3.2, star ? [0.55, 0.62, 0.95] : [0.42, 0.24, 0.18], 0.32); }
    else if (e.k === 'wisp') { const k = ND.traps ? ND.traps.GHOST[Math.floor(e.o / 5) % 3] : BLUE; burst(c, d, 12 * few, 0, 0.8, -c.model.len / 2 - 0.4, [k, WHITE, k], { sp: 5, push: 0.9, ttl: 1.2, size: 1.2 }); }
    else if (e.k === 'trick') burst(c, d, 14 * few, 0, 0.5, 0, [GOLD, WHITE, c.neon || BLUE], { sp: 6, push: 0.95, up: 0.7, ttl: 1.2, size: 1.2 });
    else if (e.k === 'stunt') burst(c, d, 26 * few, 0, 0.3, c.model.len / 2, [GOLD, c.neon || BLUE, WHITE], { sp: 8, push: 0.7, up: 1, ttl: 1.3, size: 1.3 });
    else if (e.k === 'land') { for (let i = 0; i < 10 * few; i++) { const p = S.local(c, rnd(-1, 1), 0.05, rnd(-1.6, 1.6)); smoke(c, p, d.v * 0.5, 0.5, 0.3, 2.6, wet[S.look ? S.tr.def.theme : 'city'], 0.3); } burst(c, d, 10 * few, 0, 0.1, 0.4, [GOLD, HOT], { sp: 5, push: 0.75, up: 0.4 }); }
  }
  function smoke(c, p, v, ttl, size, grow, col, a) { put(0, p[0], p[1], p[2], c.F[0] * v + rnd(-1, 1), rnd(0.3, 1.3), c.F[2] * v + rnd(-1, 1), ttl * rnd(0.8, 1.2), size, grow, col, a, 1.6, 0, 0, c.G[1] - 0.05); }

  // 차마다 계속 나오는 것
  function emit(dt, d) {
    const c = S.cars[d.i]; if (!c || !c.st || c.st.hide) return; const m = mem(d.i), few = S.lite ? 0.5 : 1, back = c.model.len / 2, t = ND.gfx.U.uTime.value, f = c.fr, fy = c.G[1], neon = c.neon, theme = wet[S.tr.def.theme] || wet.city;
    // 배기구 불길: 니트로면 파랗고 길게, 미니 부스트면 주황
    if (d.boost > 0.04) { const nit = m.hot && d.boostT > 0, b = d.boost, col = nit ? BLUE : HOT; c.model.exhaust.forEach((e, k) => { const p = S.local(c, e[0], e[1], e[2]), wob = 0.82 + 0.18 * Math.sin(t * 61 + k * 2 + d.i), L = (0.5 + b * (nit ? 2.2 : 1.3)) * wob; S.add.put(p[0], p[1], p[2], 0.26 + b * 0.1, col[0], col[1], col[2], 0.85 * b, -c.F[0] * L, -c.F[1] * L, -c.F[2] * L, fy); S.add.put(p[0], p[1], p[2], 0.13, 0.95, 0.97, 1, 0.9 * b, -c.F[0] * L * 0.5, -c.F[1] * L * 0.5, -c.F[2] * L * 0.5, fy); }); if (c.ghost) { c.jet = null; return; } const g = S.local(c, 0, 0.35, back + 0.3); S.add.put(g[0], g[1], g[2], 1.1 + b * 0.7, col[0], col[1], col[2], 0.30 * b, 0, 0, 0, fy); c.jet = [col[0], col[1], col[2], b]; if (nit) { const q = S.local(c, 0, 0.4, back + 1.4); S.add.put(q[0], q[1], q[2], 0.9 + b, neon[0], neon[1], neon[2], 0.22 * b, 0, 0, 0, fy); } } else c.jet = null; if (c.ghost) return;   // 유령 차는 니트로 불길과 빛줄기만
    // 미등 (번짐 처리를 끈 그래픽에서도 빛나 보이게)
    for (const e of c.model.tail) { const p = S.local(c, e[0], e[1], e[2] + 0.06), a = 0.20 + 0.55 * d.brakeV; S.add.put(p[0], p[1], p[2], 0.26 + 0.24 * d.brakeV, 1, 0.08, 0.12, a); }
    for (const e of c.model.head) { const p = S.local(c, e[0], e[1], e[2] - 0.1); S.add.put(p[0], p[1], p[2], 0.30, 0.85, 0.93, 1, 0.36); }
    if (d.air) return;
    // 드리프트: 뒷바퀴 연기 + 모인 만큼 색이 바뀌는 불꽃
    if (d.drift) {
      const K = ND.drive.K, lv = d.charge >= K.MINI[1] ? 2 : d.charge >= K.MINI[0] ? 1 : 0, sp = [WHITE, BLUE, HOT][lv]; m.smoke += dt * 46 * few; m.spark += dt * (lv ? 58 : 16) * few;
      for (; m.smoke >= 1; m.smoke--) { const h = c.model.hubs[Math.random() < 0.5 ? 2 : 3] || c.model.hubs[0], p = S.local(c, h.x * 1.1, 0.12, h.z + 0.2), w = Math.random() * 0.35; smoke(c, p, d.v * 0.32, 0.85, 0.32, 2.3, [0.42 + neon[0] * w, 0.42 + neon[1] * w, 0.48 + neon[2] * w], 0.2); }
      for (; m.spark >= 1; m.spark--) { const h = c.model.hubs[Math.random() < 0.5 ? 2 : 3] || c.model.hubs[0], p = S.local(c, h.x * 1.12, 0.06, h.z + 0.2), v = d.v * 0.62; put(1, p[0], p[1], p[2], c.F[0] * v + rnd(-3, 3) - c.X[0] * d.drift * 2, rnd(0.8, 4), c.F[2] * v + rnd(-3, 3) - c.X[2] * d.drift * 2, rnd(0.18, 0.4), 0.05 + lv * 0.02, 0, sp, 1, 1, 13, 0.05); }
      if (lv) for (const k of [2, 3]) { const h = c.model.hubs[k]; if (!h) continue; const p = S.local(c, h.x, 0.15, h.z + 0.25); S.add.put(p[0], p[1], p[2], 0.55 + 0.12 * Math.sin(t * 40 + k), sp[0], sp[1], sp[2], 0.5, 0, 0, 0, fy - 0.12); }
    } else m.smoke = m.spark = 0;
    // 앞차 바람을 타는 동안: 차 옆과 위로 흘러가는 바람 줄기
    if (d.human >= 0 && d.draft > 0.35 && d.v > 34) { m.wind += dt * 40 * d.draft * few; for (; m.wind >= 1; m.wind--) { const p = S.local(c, (Math.random() < 0.5 ? -1 : 1) * rnd(1.15, 2.3), rnd(0.35, 1.9), -back - rnd(0, 2.5)), v = d.v * 0.42; put(1, p[0], p[1], p[2], c.F[0] * v, c.F[1] * v, c.F[2] * v, rnd(0.18, 0.32), 0.1, 0, WIND, 0.95 * d.draft, 0.2, 0, 0.13); } } else m.wind = 0;
    // 바퀴 뒤 물보라 · 눈가루
    if (d.v > 24 && theme[3] > 0) { m.spray += dt * clamp((d.v - 20) / 50, 0, 1) * 15 * few * (d.human >= 0 ? 1.4 : 0.7); for (; m.spray >= 1; m.spray--) { const h = c.model.hubs[Math.random() < 0.5 ? 2 : 3] || c.model.hubs[0], p = S.local(c, h.x, 0.15, h.z + 0.4); smoke(c, p, d.v * 0.45, 0.5, 0.25, 2.4, theme, theme[3]); } }
    // 난간에 긁히는 불꽃
    if (m.scrape > 0) { m.scrape -= dt; const k = Math.round(dt * 90 * few + Math.random()); for (let i = 0; i < k; i++) { const p = S.local(c, m.side * 1.02, rnd(0.25, 0.6), rnd(-1.6, 1.6)), v = d.v * 0.6; put(1, p[0], p[1], p[2], c.F[0] * v + rnd(-1.5, 1.5) - f.r[0] * m.side * rnd(1, 4), rnd(0.5, 4), c.F[2] * v + rnd(-1.5, 1.5) - f.r[2] * m.side * rnd(1, 4), rnd(0.15, 0.4), 0.05, 0, Math.random() < 0.5 ? HOT : GOLD, 1, 1, 13, 0.045); } }
  }
  // 미등 빛줄기: 사람 차 먼저, 남는 줄은 앞 번호 차에게
  function trails(cars) {
    const list = cars.slice().sort((a, b) => (b.human >= 0) - (a.human >= 0) || a.i - b.i); let k = 0;
    for (const d of list) { const c = S.cars[d.i]; if (!c || !c.st || k + 1 >= S.trails.max) break; const hot = d.boost > 0.25, on = c.ghost ? (0.3 + d.boost * 0.4) * (c.st.fade === undefined ? 1 : c.st.fade) : clamp((d.v - 30) / 45, 0, 1) * 0.32 + d.boost * 0.55 + (d.drift ? 0.2 : 0), col = hot || c.ghost ? [c.neon[0] * 0.8 + 0.1, c.neon[1] * 0.8 + 0.1, c.neon[2] * 0.8 + 0.1] : [1, 0.05, 0.13]; for (const e of c.model.tail) { S.trails.add(k++, S.local(c, e[0], e[1], e[2]), c.X.map(v => v * (0.045 + d.boost * 0.05)), on, col); } }
    S.trails.end();
  }

  function party(i) {
    const c = S.cars[i]; if (!c || !c.st) return; const p = c.P, v = c.st.v || 0;
    for (let k = 0; k < (S.lite ? 60 : 130); k++) { const col = PARTY[k % PARTY.length]; put(1, p[0] + rnd(-5, 5) + c.F[0] * 12, p[1] + rnd(3, 7), p[2] + rnd(-5, 5) + c.F[2] * 12, c.F[0] * v * 0.8 + rnd(-4, 4), rnd(0, 5), c.F[2] * v * 0.8 + rnd(-4, 4), rnd(1.6, 3.2), rnd(0.07, 0.14), 0, col, 0.95, 0.7, 3.2, 0); }
    for (let b = 0; b < 3; b++) shell(p[0] + c.F[0] * (26 + b * 14) + c.X[0] * (b - 1) * 16, p[1] + rnd(13, 20), p[2] + c.F[2] * (26 + b * 14) + c.X[2] * (b - 1) * 16, PARTY[b * 2 % 5], c.F, v * 0.75);
  }
  function shell(x, y, z, col, F, v) { for (let k = 0; k < (S.lite ? 26 : 48); k++) { const a = Math.random() * 6.2832, h = rnd(-1, 1), r = Math.sqrt(1 - h * h), s = rnd(9, 13); put(1, x, y, z, Math.cos(a) * r * s + F[0] * v, h * s, Math.sin(a) * r * s + F[2] * v, rnd(0.9, 1.7), 0.16, 0, k % 4 ? col : WHITE, 1, 1.3, 4, 0.06); } }

  // 결과 화면: 세워 둔 차 위로 꽃가루, 뒤쪽 하늘에 폭죽
  let rainN = 0;
  function rain(i, dt, fire) {
    const c = S.cars[i]; if (!c || !c.st) return; const p = c.P; rainN += Math.min(dt, 0.1) * (S.lite ? 24 : 58);
    for (; rainN >= 1; rainN--) put(1, p[0] + rnd(-9, 9), p[1] + rnd(5, 8.5), p[2] + rnd(-9, 9), rnd(-1.2, 1.2), rnd(-1.4, -0.4), rnd(-1.2, 1.2), rnd(2.2, 3.8), rnd(0.05, 0.1), 0, PARTY[Math.floor(Math.random() * PARTY.length)], 0.95, 0.9, 1.7, 0);
    if (fire) { const q = rnd(-26, 26); shell(p[0] - c.F[0] * 46 + c.X[0] * q, p[1] + rnd(13, 22), p[2] - c.F[2] * 46 + c.X[2] * q, PARTY[Math.floor(Math.random() * 5)], c.F, 0); }
  }

  let twinkle = 0;
  function shine(dt) {   // 트로피 둘레
    const { P, c } = S.prizeAt, t = ND.gfx.U.uTime.value; S.add.put(P[0], P[1] + 0.72, P[2], 1.5, c[0], c[1], c[2], 0.2 + 0.04 * Math.sin(t * 2.3)); twinkle += Math.min(dt, 0.1) * 10;
    for (; twinkle >= 1; twinkle--) { const a = rnd(0, 6.2832), r = rnd(0.25, 0.68); put(1, P[0] + Math.cos(a) * r, P[1] + rnd(0.15, 1.4), P[2] + Math.sin(a) * r, 0, rnd(0.05, 0.3), 0, rnd(0.35, 0.8), rnd(0.05, 0.12), 0, Math.random() < 0.5 ? WHITE : c, 1); }
  }

  function tick(dt, cars) {
    S.add.begin(); S.smoke.begin(); if (dt > 0) for (const d of cars) emit(Math.min(dt, 0.05), d); else for (const d of cars) emit(0, d); if (S.prizeAt) shine(dt);
    for (let i = 0; i < n;) {
      const o = i * N; D[o + 6] += dt; if (D[o + 6] >= D[o + 7]) { n--; if (i < n) D.copyWithin(o, n * N, n * N + N); continue; }
      const q = Math.exp(-D[o + 14] * dt); D[o + 3] *= q; D[o + 5] *= q; D[o + 4] = D[o + 4] * q - D[o + 15] * dt; D[o] += D[o + 3] * dt; D[o + 1] += D[o + 4] * dt; D[o + 2] += D[o + 5] * dt; D[o + 8] += D[o + 9] * dt;
      const k = D[o + 6] / D[o + 7], tl = D[o + 16]; if (D[o + 17]) { const a = D[o + 13] * (1 - k * k); S.add.put(D[o], D[o + 1], D[o + 2], D[o + 8], D[o + 10], D[o + 11], D[o + 12], a, D[o + 3] * tl, D[o + 4] * tl, D[o + 5] * tl); } else S.smoke.put(D[o], D[o + 1], D[o + 2], D[o + 8], D[o + 10], D[o + 11], D[o + 12], D[o + 13] * (1 - k) * Math.min(1, k * 8), 0, 0, 0, D[o + 18]); i++;
    }
    S.add.end(); S.smoke.end(); trails(cars);
  }
  function clear() { n = 0; own.length = 0; if (S.trails) S.trails.clear(); }

  ND.fx = { clear, event, tick, party, rain, shell, get count() { return n; } };
})();
