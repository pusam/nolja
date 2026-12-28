/* ============================================================
 * 네온 드리프트 — 길
 *
 *  코스는 '직선 몇 m · 오른쪽으로 몇 도, 반지름 몇 m'를 차례로 적은 것. 처음과 끝이 이어지게 표시한 직선 둘(free)의 길이는 저절로 맞춤
 *  굽이의 시작과 끝은 부드럽게 (굽은 정도를 앞뒤로 번지게 한 뒤 길을 그림)
 *  → 3m마다 자리 · 앞 · 오른쪽 · 위 방향을 미리 계산해 두고, 달리는 자리는 길을 따라 잰 값으로 씀
 *      s 출발선부터 앞으로 (m) · d 길 가운데에서 오른쪽으로 (m) · h 길 위로 (m)
 *
 *  - TRACKS          코스 목록 (half 길 너비의 반 · bank 굽이에서 기우는 정도 · hard '어려움'의 컴퓨터 차 실력에 곱함: 잘하는 사람이 2~4등이 되게 코스마다 맞춤)
 *  - make(번호)      코스 하나 → { n, len, ds, P T R U(자리·앞·오른쪽·위), k(굽이 1/m, 오른쪽 굽이 +), slope, line(잘 달리는 줄) … }
 *  - frame(tr, s, o) s 자리의 길 { p, t, r, u, k, slope } (사이는 이어서)
 *  - lift(tr, s, d)  그 자리의 점프대 높이 (없으면 0)
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, DS = 3;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mod = (a, n) => ((a % n) + n) % n;

  // 조각: S(길이, 끝 높이, 놓을 것) 직선 · R(도, 반지름, 끝 높이, 놓을 것) 굽이 (+ 오른쪽 · - 왼쪽)
  //  놓을 것: free 이음새(길이를 저절로 맞춤) · tunnel 굴 · ramp [들머리에서 몇 m, 길이, 높이, 왼쪽, 오른쪽] 점프대 · pads [[몇 m, 옆]] 부스트 발판 · gates [몇 m] 네온 문
  //  fire [[몇 m, 'row' 셋이 나란히 차례로 · 'wall' 양쪽에 줄지어 번갈아]] 불기둥 · star [[몇 m, 옆, 몇 초 엇갈려]] 떨어지는 별똥별 · wisp [[몇 m, 처음 옆, 끝 옆]] 도깨비불 다섯
  const S = (len, y, o = {}) => Object.assign({ len, ang: 0, y }, o), R = (ang, rad, y, o = {}) => Object.assign({ len: Math.abs(ang) * Math.PI / 180 * rad, ang: ang * Math.PI / 180, y }, o);
  const TRACKS = [
    { id: 'city', name: '네온 시티', en: 'NEON CITY', hint: '비 갠 밤거리 · 직각 골목과 고가도로', theme: 'city', song: 'neon', amb: 'city', half: 9, start: [0, 0, 0],
      segs: [S(330, 0, { free: 1, pads: [[130, 0], [250, -4]], gates: [180] }), R(90, 56, 0.5), S(70, 1, { gates: [35] }), R(-90, 58, 2), S(60, 3, { pads: [[30, 4]] }), R(90, 66, 5), S(120, 7, { gates: [60] }), R(100, 54, 9), S(150, 10, { tunnel: 1, pads: [[60, 0]] }), R(-55, 70, 11), S(40, 11.5), R(135, 62, 13),
        S(110, 14, { gates: [30], ramp: [64, 16, 1.7, -4.2, 4.2] }), R(-38, 92, 14), R(38, 92, 14), S(190, 14, { free: 1, pads: [[60, -5], [60, 5]], gates: [110], ramp: [170, 16, 1.7, -4.2, 4.2] }), R(-90, 54, 12), S(110, 9, { gates: [60] }), R(-60, 64, 7.5), R(75, 60, 6), S(50, 5, { pads: [[20, 0]] }), R(-105, 58, 3), S(80, 1, { gates: [40] }), R(-90, 66, 0)] },
    { id: 'coast', name: '선셋 코스트', en: 'SUNSET COAST', hint: '노을 지는 섬 한 바퀴 · 시원한 굽이와 바위 굴', theme: 'coast', song: 'sunset', amb: 'beach', half: 9, start: [0, 0, 3],
      segs: [S(260, 3, { free: 1, pads: [[110, 4]], gates: [170] }), R(-55, 88, 5), S(60, 7), R(70, 74, 10, { gates: [50] }), S(90, 14, { pads: [[40, 0]] }), R(-110, 72, 19), S(80, 22, { gates: [30] }), R(-62, 96, 24), S(150, 24, { tunnel: 1, pads: [[70, -4]] }), R(64, 70, 21), S(60, 18, { ramp: [30, 16, 1.7, -8, 0] }), S(70, 15), R(-88, 62, 11, { gates: [70] }), S(70, 9, { pads: [[20, 4]] }),
        R(60, 78, 7), R(-128, 60, 5), S(170, 5, { free: 1, pads: [[60, 0]], gates: [110], ramp: [200, 16, 1.7, 0, 8] }), R(75, 82, 6), S(50, 7), R(-96, 66, 7, { gates: [60] }), S(60, 6), R(-90, 88, 3)] },
    { id: 'aurora', name: '오로라 고개', en: 'AURORA PASS', hint: '눈 덮인 산길 · 꼬부랑 고개와 얼음 굴', theme: 'aurora', song: 'frost', amb: 'snow', half: 8.5, start: [0, 0, 0],
      segs: [S(340, 0, { free: 1, pads: [[130, 0], [260, 4]], gates: [190], ramp: [148, 16, 1.7, -4.2, 4.2] }), R(-72, 70, 3), S(70, 6, { gates: [35] }), R(64, 61, 10), S(45, 13), R(-152, 41, 19), S(160, 27, { pads: [[50, -4]], gates: [100] }), R(166, 41, 34), S(170, 41, { pads: [[60, 4]], gates: [120] }), R(-126, 44, 46), S(165, 50, { tunnel: 1, pads: [[80, 0]] }), R(-82, 87, 50),
        S(115, 48, { ramp: [50, 18, 2.0, -4.4, 4.4], pads: [[14, 0]] }), R(32, 71, 44), S(75, 40, { gates: [40] }), R(-93, 60, 34), S(267, 20, { free: 1, pads: [[70, -4], [190, 4]], gates: [130] }), R(64, 55, 15), S(90, 9, { pads: [[30, 4]] }), R(-66, 65, 4, { gates: [40] }), S(45, 1.5), R(-95, 72, 0)] },
    { id: 'hanok', name: '달빛 한옥마을', en: 'MOONLIT VILLAGE', hint: '벚꽃 지는 봄밤 · 니트로를 채워 주는 도깨비불', theme: 'hanok', song: 'hanok', amb: 'night', half: 8.5, hard: 1.02, start: [0, 0, 2],
      segs: [S(516, 2.9, { pads: [[110, 0], [250, 4]], gates: [170], ramp: [128, 16, 1.7, -4.2, 4.2], wisp: [[310, -3.5, 3.5]], free: 1 }), R(77, 62, 3), S(105, 4.2), R(-64, 66, 5), S(124, 7, { gates: [30] }), R(66, 54, 8), S(122, 8.6, { pads: [[20, 0]] }), R(78, 50, 9), S(107, 8.4, { gates: [54], wisp: [[30, -3, 2]] }), R(-58, 58, 8), S(77, 7), R(83, 48, 6), S(145, 4.6, { gates: [60], pads: [[20, -4]], free: 1 }), R(79, 46, 4), S(107, 4, { wisp: [[28, -3, 3]] }), R(-91, 56, 4), S(98, 5.2, { gates: [40] }), R(68, 58, 6), S(135, 6, { ramp: [44, 18, 2, -4.4, 4.4], pads: [[14, 0]] }), R(-42, 60, 6), S(108, 4.7, { wisp: [[30, 2.5, -3.5]] }), R(70, 52, 4), S(149, 2.8, { gates: [60], pads: [[20, 4]] }), R(92, 62, 2)] },
    { id: 'lava', name: '불꽃 협곡', en: 'EMBER CANYON', hint: '불 뿜는 화산 · 길에서 솟는 불기둥을 조심!', theme: 'lava', song: 'ember', amb: 'lava', half: 8.5, hard: 1.03, start: [0, 0, 6],
      segs: [S(522, 8.6, { pads: [[100, 0], [240, 4]], gates: [170], ramp: [118, 18, 1.8, -4.4, 4.4], fire: [[310, 'wall'], [420, 'row']], free: 1 }), R(-85, 58, 9), S(74, 11.5), R(70, 62, 14), S(178, 17.8, { gates: [90], pads: [[40, -4]], fire: [[112, 'row']] }), R(-70, 46, 19), S(91, 21.9, { pads: [[30, 0]] }), R(-124, 44, 25), S(97, 27.8), R(87, 50, 30), S(166, 33.4, { tunnel: 1, pads: [[70, 0]] }), R(-101, 46, 35), S(177, 33.5, { ramp: [60, 18, 2.1, -4.4, 4.4], gates: [24] }), R(66, 56, 33), S(146, 29.5, { pads: [[50, 4]], fire: [[90, 'row']] }), R(-69, 54, 28), S(165, 23, { gates: [80], fire: [[36, 'wall']] }), R(-73, 52, 21), S(97, 16, { pads: [[24, -4]], free: 1 }), R(71, 48, 13), S(56, 10.7), R(-133, 50, 6)] },
    { id: 'orbit', name: '별빛 궤도', en: 'STAR ORBIT', hint: '우주를 가로지르는 유리 길 · 떨어지는 별똥별을 조심!', theme: 'orbit', song: 'orbit', amb: 'space', half: 9, hard: 0.985, start: [0, 0, 2], bank: 0.34,
      segs: [S(583, 2.9, { pads: [[120, 0], [300, -4]], gates: [200], ramp: [140, 18, 1.8, -4.4, 4.4], star: [[372, 4, 0], [400, -4, 1.9], [428, 0.5, 3.8], [456, 4.5, 1.1], [484, -3.5, 3.0]], free: 1 }), R(21, 130, 3), S(150, 5, { gates: [60], star: [[86, -4, 0.6], [112, 3.5, 3.2]] }), R(-42, 105, 6), S(99, 8), R(95, 60, 10), S(120, 12.8, { pads: [[40, 0]] }), R(81, 64, 15), S(149, 18.4, { gates: [70], star: [[40, 4, 2.4], [96, -4.5, 0.2]] }), R(88, 76, 21), S(570, 26.4, { ramp: [110, 20, 2.4, -9, 9], pads: [[60, 0], [330, -4], [330, 4]], gates: [260, 450], star: [[236, -4, 0.4], [290, 4, 2.2], [392, 0, 4.0], [420, -4.5, 1.5], [474, 3.5, 3.1]], free: 1 }), R(-41, 84, 27), S(161, 23.8, { pads: [[50, 4]] }), R(-74, 72, 22), S(125, 17.3, { gates: [60], star: [[78, 3.5, 1.0]] }), R(58, 62, 15), S(109, 11.7, { pads: [[30, 0]] }), R(-90, 58, 9), S(60, 6.5), R(-96, 66, 2)] },
  ];

  const blur = (v, r, times = 1) => { let a = v; const n = v.length; for (let q = 0; q < times; q++) { const b = new Float64Array(n); let t = 0; for (let j = -r; j <= r; j++) t += a[mod(j, n)]; for (let i = 0; i < n; i++) { b[i] = t / (2 * r + 1); t += a[(i + r + 1) % n] - a[mod(i - r, n)]; } a = b; } return a; };

  // 조각들 → 굽은 정도 → 길. 표시한 직선 둘의 길이를 늘이고 줄여서 끝을 처음에 맞춤 (직선을 늘리면 그 뒤가 통째로 밀리므로 한 번에 풀림)
  function lay(def) {
    const L = def.segs.map(q => q.len), step = 1, total = def.segs.reduce((a, q) => a + q.ang, 0), turn = Math.round(total / (2 * Math.PI)) * 2 * Math.PI, fix = (turn - total) / def.segs.filter(q => q.ang).length, out = {};
    for (let it = 0; it < 6; it++) {
      const len = L.reduce((a, b) => a + b, 0), n = Math.round(len / step), h = len / n, k = new Float64Array(n), at = [0]; L.forEach(v => at.push(at[at.length - 1] + v));
      def.segs.forEach((q, j) => { if (!q.ang) return; const a = at[j] / h, b = at[j + 1] / h, c = (q.ang + fix) / (at[j + 1] - at[j]); for (let i = Math.floor(a); i < b; i++) k[i % n] += c * (Math.min(i + 1, b) - Math.max(i, a)); });
      const kk = blur(k, 9, 2), X = new Float64Array(n + 1), Z = new Float64Array(n + 1), th = new Float64Array(n + 1); for (let i = 0; i < n; i++) { th[i + 1] = th[i] + kk[i] * h; const m = (th[i] + th[i + 1]) / 2; X[i + 1] = X[i] + Math.cos(m) * h; Z[i + 1] = Z[i] + Math.sin(m) * h; }
      const f = def.segs.map((q, j) => j).filter(j => def.segs[j].free), ang = f.map(j => th[Math.round((at[j] + at[j + 1]) / 2 / h)]), ex = -X[n], ez = -Z[n], c0 = Math.cos(ang[0]), s0 = Math.sin(ang[0]), c1 = Math.cos(ang[1]), s1 = Math.sin(ang[1]), det = c0 * s1 - c1 * s0;
      Object.assign(out, { len, n, h, X, Z, th, at, err: Math.hypot(ex, ez) }); if (out.err < 0.02) break; L[f[0]] += (ex * s1 - c1 * ez) / det; L[f[1]] += (c0 * ez - ex * s0) / det;
    }
    // 높이: 조각 끝마다 적은 값을 곧게 잇고 앞뒤로 번지게
    const { n, h, at } = out, y = new Float64Array(n); let y0 = def.start[2]; def.segs.forEach((q, j) => { for (let i = Math.ceil(at[j] / h); i < at[j + 1] / h && i < n; i++) y[i] = y0 + (q.y - y0) * (i * h - at[j]) / (at[j + 1] - at[j]); y0 = q.y; }); out.Y = blur(y, 26, 2);
    out.lens = L; return out;
  }

  // 잘 달리는 줄: 굽이를 가장 완만하게 지나는 옆자리 (컴퓨터 차와 '아이 도움'이 따라감). 굵은 칸(9m)으로 풀고 이어 붙임
  function raceLine(k, ds, half) {
    const n = k.length, q = 3, m = Math.floor(n / q), H = ds * n / m, KK = new Float64Array(m), d = new Float64Array(m), c = new Float64Array(m), lim = half - 2.6;
    for (let i = 0; i < m; i++) { let t = 0; const a = Math.floor(i * n / m), b = Math.floor((i + 1) * n / m); for (let j = a; j < b; j++) t += k[j]; KK[i] = t / (b - a); }
    const W = H * H, step = W * W * 0.058;
    for (let it = 0; it < 1500; it++) {
      for (let i = 0; i < m; i++) c[i] = KK[i] + (d[i ? i - 1 : m - 1] - 2 * d[i] + d[i + 1 === m ? 0 : i + 1]) / W;
      for (let i = 0; i < m; i++) d[i] = clamp(d[i] - step * (c[i ? i - 1 : m - 1] - 2 * c[i] + c[i + 1 === m ? 0 : i + 1]) / W, -lim, lim);
    }
    const line = new Float32Array(n), bend = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i * m / n - 0.5, a = Math.floor(x), f = x - a, g = v => v[mod(a, m)] * (1 - f) + v[mod(a + 1, m)] * f; line[i] = g(d); bend[i] = g(c); }
    return { line: Float32Array.from(blur(line, 3, 2)), bend: Float32Array.from(blur(bend, 2, 2)) };
  }

  function make(index) {
    const def = TRACKS[index], g = lay(def), len = g.len, n = Math.round(len / DS), ds = len / n, P = new Float32Array(n * 3), T = new Float32Array(n * 3), Rt = new Float32Array(n * 3), U = new Float32Array(n * 3), k = new Float64Array(n), slope = new Float32Array(n);
    const at = (v, i, wrap) => { const x = i * g.n / n, a = Math.floor(x), f = x - a; return v[a % g.n] * (1 - f) + (wrap ? v[(a + 1) % g.n] : v[a + 1]) * f; }, ex = g.X[g.n], ez = g.Z[g.n];   // 아주 작게 남은 어긋남은 길 전체에 나눔
    for (let i = 0; i < n; i++) { P[i * 3] = def.start[0] + at(g.X, i) - ex * i / n; P[i * 3 + 1] = at(g.Y, i, true); P[i * 3 + 2] = def.start[1] + at(g.Z, i) - ez * i / n; }
    for (let i = 0; i < n; i++) { const a = ((i + n - 1) % n) * 3, b = ((i + 1) % n) * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], l = Math.hypot(dx, dy, dz); T[i * 3] = dx / l; T[i * 3 + 1] = dy / l; T[i * 3 + 2] = dz / l; slope[i] = dy / Math.hypot(dx, dz); }
    for (let i = 0; i < n; i++) { const a = ((i + n - 1) % n) * 3, b = ((i + 1) % n) * 3; let q = Math.atan2(T[b + 2], T[b]) - Math.atan2(T[a + 2], T[a]); q -= Math.round(q / (2 * Math.PI)) * 2 * Math.PI; k[i] = q / (2 * ds); }
    const kk = Float32Array.from(k), lean = def.bank || 0.16, bank = blur(k.map(v => clamp(v * 9 * lean / 0.16, -lean, lean)), 6, 2);
    for (let i = 0; i < n; i++) {   // 굽이에서는 바깥쪽이 올라감
      const tx = T[i * 3], ty = T[i * 3 + 1], tz = T[i * 3 + 2], h = Math.hypot(tx, tz), rx = -tz / h, rz = tx / h, ux = -tx * ty / h, uy = h, uz = -tz * ty / h, c = Math.cos(bank[i]), s = Math.sin(bank[i]);
      Rt[i * 3] = rx * c - ux * s; Rt[i * 3 + 1] = -uy * s; Rt[i * 3 + 2] = rz * c - uz * s; U[i * 3] = ux * c + rx * s; U[i * 3 + 1] = uy * c; U[i * 3 + 2] = uz * c + rz * s;
    }
    const { line, bend } = raceLine(kk, ds, def.half), tr = { index, def, lens: g.lens, n, len, ds, P, T, R: Rt, U, k: kk, slope, bank, line, bend, W: def.half, err: g.err, ramps: [], pads: [], gates: [], tunnels: [], traps: [], wisps: [], t0: 0 };   // traps·wisps: 길 위의 것들 (규칙은 drive.js, 그림은 traps.js) · t0 불기둥 시계의 0초
    def.segs.forEach((q, j) => { const a = g.at[j]; if (q.ramp) { const [s, l, h, x, y] = q.ramp; tr.ramps.push({ s: a + s, l, h, a: x, b: y }); } for (const [s, d] of q.pads || []) tr.pads.push({ s: a + s, d, w: 1.9, l: 7 }); for (const s of q.gates || []) tr.gates.push(a + s); if (q.tunnel) tr.tunnels.push({ a: a + 6, b: g.at[j + 1] - 6 });
      for (const [s, how] of q.fire || []) { if (how === 'row') [-5, 0, 5].forEach((d, i) => tr.traps.push({ k: 'fire', s: a + s, d, r: 1.9, T: 4.5, o: i * 1.5 })); else for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) tr.traps.push({ k: 'fire', s: a + s + i * 13, d: sd * 4.6, r: 1.9, T: 4.8, o: (sd > 0 ? 2.4 : 0) - i * 0.17 }); }
      for (const [s, d, o] of q.star || []) tr.traps.push({ k: 'star', s: a + s, d, r: 2.1, T: 5.4, o });
      for (const [s, d0, d1] of q.wisp || []) for (let i = 0; i < 5; i++) tr.wisps.push({ i: tr.wisps.length, s: a + s + i * 10, d: d0 + (d1 - d0) * i / 4, at: [-99, -99] });   // at: 사람마다 마지막으로 먹은 때
    });
    tr.inTunnel = s => { const q = mod(s, len); for (const t of tr.tunnels) if (q >= t.a && q <= t.b) return 1; return 0; };
    return tr;
  }
  const newFrame = () => ({ p: [0, 0, 0], t: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0], k: 0, slope: 0, i: 0, f: 0 });
  function frame(tr, s, o = newFrame()) {
    const x = mod(s, tr.len) / tr.ds, i = Math.min(tr.n - 1, Math.floor(x)), f = x - i, j = i + 1 === tr.n ? 0 : i + 1, g = 1 - f;
    for (let q = 0; q < 3; q++) {
      const a = i * 3 + q, b = j * 3 + q;
      o.p[q] = tr.P[a] * g + tr.P[b] * f; o.t[q] = tr.T[a] * g + tr.T[b] * f; o.r[q] = tr.R[a] * g + tr.R[b] * f; o.u[q] = tr.U[a] * g + tr.U[b] * f;
    }
    o.k = tr.k[i] * g + tr.k[j] * f; o.slope = tr.slope[i] * g + tr.slope[j] * f; o.i = i; o.f = f;
    return o;
  }
  const sample = (tr, arr, s) => { const x = mod(s, tr.len) / tr.ds, i = Math.min(tr.n - 1, Math.floor(x)), f = x - i; return arr[i] * (1 - f) + arr[i + 1 === tr.n ? 0 : i + 1] * f; };
  function lift(tr, s, d) { const q = mod(s, tr.len); for (const r of tr.ramps) if (q >= r.s && q <= r.s + r.l && d > r.a - 0.6 && d < r.b + 0.6) return r.h * Math.pow((q - r.s) / r.l, 1.25); return 0; }

  ND.TRACKS = TRACKS; ND.track = { make, frame, newFrame, sample, lift, mod, clamp, DS };
})();
