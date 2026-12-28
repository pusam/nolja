// 테니스 경기장 (3D): 계단 관중석 · 공을 따라 고개를 돌리는 동물 구경꾼 · 부엉이 심판 · 펭귄 볼키즈 · 긴 의자와 양산 · 깃발 줄 · 나무와 언덕 · 하늘 · 꽃가루
//  N.court.make(C, lite) — C는 코트 치수 (tennis.js) · lite는 구경꾼 그림을 작게 (텔레비전). 좌표는 three.js 그대로: x 오른쪽 · y 위 · z 뒤쪽이 음수
//    → { root, detail(관중 비율 0~1, 매끈한 테두리), tick(dt, { ball 모두가 보는 곳, cheer [P1 편, P2 편] 0~1, call 심판이 가리키는 쪽 (1 P1 · -1 P2), fetch 볼키즈가 주울 공, party 꽃가루 }) }
//  움직이지 않는 것은 빛을 미리 칠해 한 덩어리로 묶음 (텔레비전에서도 가볍게). 진짜 그림자는 '높음'에서만
(() => {
'use strict';
const N = window.Nolja = window.Nolja || {};
const FONT = '"Pretendard","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const hex = s => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rng = s => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: true }), w, h); return c; }

// ---------- 모양 모으기: 삼각형에 빛까지 칠해서 하나로 ----------
const SUN = [-0.239, 0.751, 0.615], DUSK = [0.66, 0.6, 0.86];   // 해가 있는 쪽 (tennis.js의 그림자 빛과 같음) · 그늘에 섞는 보랏빛
function lit(c, nx, ny, nz, ao = 1) {
  const k = clamp((0.5 + 0.12 * ny + 0.5 * Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2])) * ao, 0, 1.05);
  return [c[0] * lerp(DUSK[0], 1.02, k), c[1] * lerp(DUSK[1], 1.01, k), c[2] * lerp(DUSK[2], 1, k)];
}
class Bag {
  constructor() { this.P = []; this.C = []; this.I = []; this.n = 0; }
  v(x, y, z, c) { this.P.push(x, y, z); this.C.push(c[0], c[1], c[2]); return this.n++; }
  tri(a, b, c) { this.I.push(a, b, c); }
  quad(a, b, c, d) { this.I.push(a, b, c, a, c, d); }
  face(p, n, c, ao = 1, ao2 = ao) { const lo = lit(c, n[0], n[1], n[2], ao), hi = lit(c, n[0], n[1], n[2], ao2); this.quad(this.v(...p[0], lo), this.v(...p[1], lo), this.v(...p[2], hi), this.v(...p[3], hi)); }   // 아래 두 점 · 위 두 점
  box(x0, x1, y0, y1, z0, z1, c, top = c) {
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], c, 0.86, 1); this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], c, 0.86, 1);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], c, 0.86, 1); this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], c, 0.86, 1);
    this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], top);
  }
  // 둥근 덩어리. r [가로, 세로, 앞뒤] · rough 울퉁불퉁 · top 위쪽 색 · bent 앞뒤로 기울기
  ball(x, y, z, r, c, { seg = 12, rough = 0, rand = null, top = c, tilt = 0, roll = 0, ao = 0.18 } = {}) {
    const m = Math.max(5, Math.round(seg * 0.6)), at = [], ct = Math.cos(tilt), st = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll), turn = (a, b, e) => { const Y = b * ct - e * st, Z = b * st + e * ct; return [a * cr - Y * sr, a * sr + Y * cr, Z]; };
    for (let j = 0; j <= m; j++) for (let i = 0; i <= seg; i++) {
      const th = j / m * Math.PI, ph = i / seg * TAU, nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph), k = rough && rand ? 1 + rough * (Math.sin(i % seg * 2.3 + j * 1.7) * 0.6 + Math.sin(i % seg * 4.1 - j * 2.9) * 0.4) : 1;
      const p = turn(nx * r[0] * k, ny * r[1] * k, nz * r[2] * k), q = turn(nx / r[0], ny / r[1], nz / r[2]), l = Math.hypot(...q) || 1;
      at.push(this.v(x + p[0], y + p[1], z + p[2], lit(mix(c, top, clamp(ny * 0.8 + 0.35, 0, 1)), q[0] / l, q[1] / l, q[2] / l, 1 - ao * clamp(-ny, 0, 1))));
    }
    for (let j = 0; j < m; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; if (j) this.tri(at[a], at[a + 1], at[b]); if (j < m - 1) this.tri(at[a + 1], at[b + 1], at[b]); }
  }
  // 위아래로 선 기둥 (r0 아래 · r1 위)
  tube(x, y0, y1, z, r0, r1, c, seg = 8, dx = 0, dz = 0) {
    const a = []; for (let i = 0; i <= seg; i++) { const ph = i / seg * TAU, nx = Math.cos(ph), nz = Math.sin(ph), k = lit(c, nx, 0, nz); a.push(this.v(x + nx * r0, y0, z + nz * r0, k), this.v(x + dx + nx * r1, y1, z + dz + nz * r1, k)); }
    for (let i = 0; i < seg; i++) { const j = i * 2; this.tri(a[j], a[j + 1], a[j + 3]); this.tri(a[j], a[j + 3], a[j + 2]); }
    if (r1 > 0.001) { const k = lit(c, 0, 1, 0), m = this.v(x + dx, y1, z + dz, k), t = []; for (let i = 0; i <= seg; i++) { const ph = i / seg * TAU; t.push(this.v(x + dx + Math.cos(ph) * r1, y1, z + dz + Math.sin(ph) * r1, k)); } for (let i = 0; i < seg; i++) this.tri(m, t[i + 1], t[i]); }
  }
  // 줄무늬 양산 (꼭대기 y1 · 끝 y0)
  shade(x, y0, y1, z, r, c1, c2, seg = 16) {
    const m = 4; for (let i = 0; i < seg; i++) { const c = i >> 1 & 1 ? c1 : c2; for (let j = 0; j < m; j++) { const f = k => { const a = k / m * 1.25; return [Math.sin(a) / Math.sin(1.25) * r, lerp(y0, y1, (Math.cos(a) - Math.cos(1.25)) / (1 - Math.cos(1.25)))]; }, [r0, h0] = f(j), [r1, h1] = f(j + 1), ids = []; for (const [k, R, h] of [[i, r1, h1], [i + 1, r1, h1], [i + 1, r0, h0], [i, r0, h0]]) { const p = k / seg * TAU, up = 1 - R / r * 0.65; ids.push(this.v(x + Math.cos(p) * R, h, z + Math.sin(p) * R, lit(c, Math.cos(p) * (1 - up), up, Math.sin(p) * (1 - up)))); } this.quad(ids[1], ids[0], ids[3], ids[2]); const inn = ids.map(q => this.v(this.P[q * 3], this.P[q * 3 + 1] - 0.01, this.P[q * 3 + 2], [c[0] * 0.8, c[1] * 0.76, c[2] * 0.88])); this.quad(inn[0], inn[1], inn[2], inn[3]); } }
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setIndex(this.I); g.computeBoundingSphere(); return g; }
}
let paint = null;   // 미리 칠한 빛 그대로 보이는 칠 하나를 같이 씀
const mesh = (bag, more) => new THREE.Mesh(bag.geo(), more || paint);

// ---------- 색 ----------
const COL = { step: hex('#d6cbf1'), rise: hex('#b4a5de'), aisle: hex('#f3ead8'), wall: hex('#7466b0'), cap: hex('#fff3d6'), grass: hex('#a9cf97'), grass2: hex('#8fbf8a'), wood: hex('#e7c79c'), white: hex('#fffaf0'), violet: hex('#6254a3'), gold: hex('#ffd36b'), bark: hex('#8d7065') };
const SEATS = ['#f7b7cf', '#a8d8c6', '#ffe0a0', '#a9c8f5', '#cdb5f0'].map(hex);
const TEAM = [['#3688ff', '#6fb0ff', '#2563d8', '#a4ccff'].map(hex), ['#fb729b', '#ff9dba', '#e2487a', '#ffc0d3'].map(hex)];   // P1 파랑 편 · P2 분홍 편

// ---------- 둘레 길: 왼쪽 → 왼쪽 뒤 모서리 → 뒤 → 오른쪽 뒤 모서리 → 오른쪽. d는 광고판에서 밖으로 물러난 거리 ----------
const EDGE = 10.4, BACK = 6.7, NEAR = 15, ROUND = 2.2;   // 공이 튕겨 나오는 울타리(좌우 10m · 뒤 6.2m) 바로 바깥
function ring(C) {
  const Z = -(C.len + BACK), R = ROUND, arc = d => (R + d) * Math.PI / 2;
  return [
    { len: () => NEAR - Z - R, at: (f, d) => [-EDGE - d, lerp(NEAR, Z + R, f)], n: () => [1, 0] },
    { round: true, len: arc, at: (f, d) => { const a = f * Math.PI / 2; return [-EDGE + R - (R + d) * Math.cos(a), Z + R - (R + d) * Math.sin(a)]; }, n: f => [Math.cos(f * Math.PI / 2), Math.sin(f * Math.PI / 2)] },
    { len: () => 2 * (EDGE - R), at: (f, d) => [lerp(-EDGE + R, EDGE - R, f), Z - d], n: () => [0, 1] },
    { round: true, len: arc, at: (f, d) => { const a = f * Math.PI / 2; return [EDGE - R + (R + d) * Math.sin(a), Z + R - (R + d) * Math.cos(a)]; }, n: f => [-Math.sin(f * Math.PI / 2), Math.cos(f * Math.PI / 2)] },
    { len: () => NEAR - Z - R, at: (f, d) => [EDGE + d, lerp(Z + R, NEAR, f)], n: () => [-1, 0] },
  ];
}
const ROWS = 10, FIRST = 0.42, DEEP = 0.94, UP = 0.46, LOW = 1.0;   // 관중석 줄 수 · 광고판 뒤 여유 · 한 줄 깊이와 높이 · 첫 줄 높이
const AISLE = { 0: [6.2, 16.4, 26.6, 36.8], 2: [0.55, 7.4, 14.25], 4: [3.4, 13.6, 23.8, 34] }, WIDE = 0.55;   // 계단 통로 (길 처음부터 m)

function stands(root, parts) {
  const B = new Bag();
  parts.forEach((p, k) => {
    const L = p.len(0), cuts = [0, 1], way = (AISLE[k] || []).filter(a => a < L); for (const a of way) cuts.push(Math.max(0, (a - WIDE) / L), Math.min(1, (a + WIDE) / L)); if (p.round) for (let i = 1; i < 8; i++) cuts.push(i / 8); else for (let i = 1; i < 6; i++) cuts.push(i / 6);
    const F = cuts.sort((a, b) => a - b).filter((f, i, a) => !i || f - a[i - 1] > 1e-4);
    for (let i = 0; i < F.length - 1; i++) {
      const f0 = F[i], f1 = F[i + 1], mid = (f0 + f1) / 2 * L, walk = way.some(a => Math.abs(mid - a) < WIDE), block = SEATS[(k * 3 + way.filter(a => a < mid).length + (p.round ? 1 : 0)) % 5], n0 = p.n(f0), n1 = p.n(f1), nm = [(n0[0] + n1[0]) / 2, (n0[1] + n1[1]) / 2], q = (f, d, y) => { const [x, z] = p.at(f, d); return [x, y, z]; };
      const wall = (d, y0, y1, c, a0, a1) => B.face([q(f0, d, y0), q(f1, d, y0), q(f1, d, y1), q(f0, d, y1)], [nm[0], 0, nm[1]], c, a0, a1), flat = (d0, d1, y, c, a0 = 1, a1 = 1) => B.face([q(f0, d0, y), q(f1, d0, y), q(f1, d1, y), q(f0, d1, y)], [0, 1, 0], c, a0, a1);
      flat(0, FIRST, LOW, COL.cap);
      for (let r = 0; r < ROWS; r++) { const d = FIRST + r * DEEP, y = LOW + r * UP; if (r) wall(d, y - UP, y, walk ? COL.aisle : COL.rise, 0.78, 0.98); flat(d, d + DEEP, y, walk ? COL.aisle : COL.step, 1, 0.84); if (!walk) { wall(d + 0.62, y, y + 0.34, block, 0.82, 1); flat(d + 0.62, d + 0.7, y + 0.34, block); } else { wall(d + DEEP * 0.5, y, y + UP * 0.5, COL.aisle, 0.86, 1); flat(d + DEEP * 0.5, d + DEEP, y + UP * 0.5, COL.aisle); } }
      const d = FIRST + ROWS * DEEP, y = LOW + (ROWS - 1) * UP; wall(d, y, y + 1.15, COL.wall, 0.84, 1); wall(d - 0.03, y + 0.78, y + 0.94, COL.gold, 1, 1); flat(d - 0.06, d + 0.4, y + 1.15, COL.cap); B.face([q(f1, d + 0.4, 0), q(f0, d + 0.4, 0), q(f0, d + 0.4, y + 1.15), q(f1, d + 0.4, y + 1.15)], [-nm[0], 0, -nm[1]], COL.wall, 0.7, 0.95);
    }
  });
  const m = mesh(B); m.name = '관중석'; root.add(m); return m;
}

// ---------- 광고판: 글자가 천천히 흐르고, 점수가 나면 반짝 ----------
const WORDS = ['NOLJA  /  MONSTER RALLY', '★  오늘도 통통 튀게  ★', 'NOLJA  /  MONSTER RALLY', '●  멋진 샷, 기대할게요  ●'], SIGN = 26;   // SIGN: 그림 한 바퀴가 덮는 길이 (m)
function boards(root, parts) {
  const c = canvas(2496, 96, (g, w, h) => {
    g.fillStyle = '#5b4f99'; g.fillRect(0, 0, w, h); const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.13)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(20,10,60,0.22)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8c98f'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5); g.textAlign = 'center'; g.textBaseline = 'middle';
    WORDS.forEach((s, i) => { const x = (i + 0.5) * w / WORDS.length; g.fillStyle = i % 2 ? '#ffe2a1' : '#f8f0da'; g.font = `700 ${i % 2 ? 40 : 38}px ${FONT}`; g.fillText(s, x, h / 2 + 2); g.fillStyle = i % 2 ? '#fb9dbb' : '#8fc3ff'; g.beginPath(); g.arc(i * w / WORDS.length, h / 2, 7, 0, 7); g.fill(); });
    g.fillStyle = '#8fc3ff'; g.beginPath(); g.arc(w, h / 2, 7, 0, 7); g.fill();
  });
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  const P = [], U = [], I = []; let run = 0, n = 0;
  for (const p of parts) { const L = p.len(0), m = p.round ? 10 : 1; for (let i = 0; i <= m; i++) { const [x, z] = p.at(i / m, 0), u = (run + L * i / m) / SIGN; P.push(x, 0, z, x, 1, z); U.push(u, 0, u, 1); if (i) I.push(n - 2, n, n + 1, n - 2, n + 1, n - 1); n += 2; } run += L; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, color: 0xe9e4ff, side: THREE.DoubleSide })); m.name = '광고판'; root.add(m); return { mat: m.material, tex: t };
}

// ---------- 구경꾼: 네모 하나에 한 명. 몸 그림 + 얼굴 그림(공 쪽으로 살짝 밀어서 고개를 돌린 것처럼) ----------
//  그림의 색은 자리표: 빨강 = 옷 · 초록 = 털 · 파랑 = 어두운 데 · 하양 = 흰 데 (섞으면 섞인 색)
const KINDS = 8;   // 토끼 · 곰 · 고양이 · 강아지 · 생쥐 · 판다 · 병아리 · 개구리
const FURS = [['#fff6ef', '#e9d9cf', '#c9b2a6', '#f6cfd8'], ['#b98257', '#d9a572', '#8f674f', '#f0d3a2'], ['#f0a860', '#9aa0b4', '#fff1dc', '#76708f'], ['#e8c189', '#a87b55', '#fff3e2', '#c99a6b'], ['#c3bccf', '#a79fb8', '#e2d8cf', '#b9a2a0'], ['#fffaf4', '#fffaf4', '#fff6ee', '#fffaf4'], ['#ffe07a', '#fff0b0', '#ffd35c', '#fff6d8'], ['#9ad27f', '#7cc48c', '#b7de86', '#8fd0a8']].map(l => l.map(hex));
const GUEST = ['#fff3d8', '#bfe6cf', '#ffd9a0', '#d3c0f5', '#ffc6b8', '#bfe0ff', '#f2e3a0'].map(hex);
function fanTex(k) {
  const W = 64, H = 128, R = '#ff0000', G = '#00ff00', B = '#0000ff', X = '#ffffff', PALE = '#80ff80', DEEP2 = '#00ff66';   // 옅은 털(흰 데와 반반) · 짙은 털
  return canvas(1024 * k, 256 * k, g => {
    const e = (x, y, a, b, col, q = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, a, b, q, 0, 7); g.fill(); }, poly = (col, ...p) => { g.fillStyle = col; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); }, line = (col, w, f) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); f(); g.stroke(); };
    g.clearRect(0, 0, 1024 * k, 256 * k); g.scale(k, k);
    for (let i = 0; i < KINDS * 2; i++) {
      const kind = i >> 1, up = i & 1, x = i * W + W / 2, fur = kind === 5 ? X : G, limb = kind === 5 ? B : G; g.save(); g.beginPath(); g.rect(i * W + 1, 0, W - 2, H); g.clip();
      if (up) {   // 만세: 팔을 들고 응원 도구를 흔듦
        for (const s of [-1, 1]) { e(x + s * 21, 84, 5.6, 17, R, s * 0.32); e(x + s * 25.5, 66, 5.2, 7, limb, s * 0.2); }
        if (kind % 4 === 0) { line(X, 2, () => { g.moveTo(x + 26, 68); g.lineTo(x + 26, 32); }); poly(R, x + 26, 32, x + 26, 48, x + 8, 40); } else if (kind % 4 === 1) for (const s of [-1, 1]) { e(x + s * 25, 57, 6.6, 6.6, R); e(x + s * 25, 57, 3, 3, X); } else if (kind % 4 === 2) { e(x - 24, 52, 7, 9, X); e(x - 24, 52, 4.6, 6.4, R); }
      } else for (const s of [-1, 1]) e(x + s * 19, 106, 7, 19, R, s * -0.12);
      g.fillStyle = R; g.beginPath(); g.moveTo(x - 21, 128); g.bezierCurveTo(x - 22, 100, x - 20, 78, x - 9, 76); g.lineTo(x + 9, 76); g.bezierCurveTo(x + 20, 78, x + 22, 100, x + 21, 128); g.fill(); e(x, 117, 11, 17, '#ff4646'); if (kind === 6) e(x, 104, 13, 14, PALE);
      if (!up) for (const s of [-1, 1]) e(x + s * 11, 117, 6.6, 5, limb, s * 0.2);
      if (kind === 0) for (const s of [-1, 1]) { e(x + s * 9.5, 31, 5.8, 20, fur, s * 0.13); e(x + s * 9.5, 33, 2.7, 14, PALE, s * 0.13); }
      else if (kind === 1 || kind === 5) for (const s of [-1, 1]) { e(x + s * 15.5, 47, 7.6, 7.6, limb); if (kind === 1) e(x + s * 15.5, 48, 4, 4, PALE); }
      else if (kind === 2) for (const s of [-1, 1]) { poly(fur, x + s * 5, 48, x + s * 19, 33, x + s * 21, 56); poly(PALE, x + s * 10, 47, x + s * 17, 39, x + s * 18, 52); }
      else if (kind === 4) for (const s of [-1, 1]) { e(x + s * 18.5, 45, 10.5, 10.5, fur); e(x + s * 18.5, 45, 6.6, 6.6, PALE); }
      else if (kind === 7) for (const s of [-1, 1]) e(x + s * 10.5, 45, 8, 8, fur);
      e(x, 64, 21, 19, fur); if (kind === 3) for (const s of [-1, 1]) e(x + s * 20, 66, 6, 15, DEEP2, s * -0.16);
      if (kind === 6) { e(x - 3, 43, 2.6, 6, fur, -0.3); e(x + 3, 42, 2.6, 6.6, fur, 0.25); }
      if (kind === 1 || kind === 3) { g.fillStyle = R; g.beginPath(); g.ellipse(x, 53, 19, 11.5, 0, Math.PI, TAU); g.fill(); e(x, 53, 21, 2.6, R); e(x, 53.4, 12, 1.5, X); }   // 모자
      if (kind === 0 || kind === 4) { line(R, 3.6, () => { g.ellipse(x, 66, 20.5, 19, 0, Math.PI * 1.17, Math.PI * 1.83); }); }   // 머리띠
      g.restore();
      // 얼굴 (아랫단에 같은 자리로)
      const y = 128 + 64; g.save(); g.beginPath(); g.rect(i * W + 1, 128, W - 2, H); g.clip();
      if (kind === 1 || kind === 2 || kind === 3) e(x, y + 7.5, 9, 6.8, kind === 1 ? PALE : X); if (kind === 5) for (const s of [-1, 1]) e(x + s * 8.4, y, 6, 7, B, s * 0.5); if (kind === 7) e(x, y + 9, 13, 6, PALE);
      const ex = kind === 7 ? 10.5 : 8, ey = kind === 7 ? y - 19 : y;
      for (const s of [-1, 1]) if (up && kind % 3 !== 1) line(kind === 5 ? X : B, 2.5, () => { g.arc(x + s * ex, ey + 2, 3.6, Math.PI * 1.12, Math.PI * 1.88); }); else { e(x + s * ex, ey, 3.1, 4.2, kind === 5 ? X : B); e(x + s * ex + (kind === 5 ? 0.4 : 1), ey - 1.5, 1.3, 1.5, kind === 5 ? B : X); }
      if (kind === 6) poly('#ff2020', x - 5, y + 5, x + 5, y + 5, x, y + (up ? 13 : 10)); else if (kind !== 7) e(x, y + 5, 2.7, 1.9, B);
      if (up) { g.fillStyle = B; g.beginPath(); g.arc(x, y + (kind === 7 ? 6 : 8.4), kind === 7 ? 6.6 : 4.4, 0, Math.PI); g.fill(); } else if (kind === 7) line(B, 1.7, () => { g.arc(x, y + 1, 10, 0.5, Math.PI - 0.5); }); else if (kind !== 6) line(B, 1.5, () => { g.arc(x - 2.4, y + 7.2, 2.5, 0.1, Math.PI - 0.2); g.moveTo(x + 4.9, y + 7.3); g.arc(x + 2.4, y + 7.2, 2.5, 0.1, Math.PI - 0.2); });
      g.restore();
    }
  });
}
function crowd(root, parts, uni, lite) {
  const r = rng(71), S = [];
  parts.forEach((p, k) => { for (let row = 0; row < ROWS; row++) {
    const d = FIRST + (row + 0.44) * DEEP, y = LOW + row * UP, L = p.len(d), L0 = p.len(0), gap = 0.74, m = Math.floor(L / gap);
    for (let i = 0; i < m; i++) {
      const f = (i + 0.5 + (r() - 0.5) * 0.22) / m, along = f * L0; if (!p.round && AISLE[k].some(a => Math.abs(along - a) < WIDE + 0.24) || r() < 0.1) continue;
      const [x, z] = p.at(f, d + (r() - 0.5) * 0.1), kind = Math.floor(r() * KINDS), fan = r() < 0.62 ? (r() < clamp(0.5 - x / 22, 0.06, 0.94) ? 0 : 1) : 0.5, shirt = fan === 0.5 ? GUEST[Math.floor(r() * GUEST.length)] : TEAM[fan][Math.floor(r() * r() * 4)], fur = FURS[kind][Math.floor(r() * 4)];   // 왼쪽엔 P1 편, 오른쪽엔 P2 편이 많이
      S.push({ at: r(), P: [x, y, z, 0.98 + r() * 0.16], C: [...shirt, fan], F: [...fur, r() * TAU], D: [kind, r(), 0.9 + r() * 0.12, row / ROWS] });
    }
  } });
  S.sort((a, b) => a.at - b.at);   // 섞어 두면 앞에서부터 일부만 그려도 골고루 듬성듬성
  const g = new THREE.InstancedBufferGeometry(), full = S.length; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, key] of [['aP', 'P'], ['aC', 'C'], ['aF', 'F'], ['aD', 'D']]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(S.flatMap(s => s[key])), 4)); g.instanceCount = full;
  const t = new THREE.CanvasTexture(fanTex(lite ? 1 : 2)); t.anisotropy = 4; uni.uTex = { value: t };
  // 매끈한 테두리(SOFT)는 투명한 정도를 화면의 투명도에는 안 적음 (적으면 캔버스 뒤의 흰 페이지가 비쳐 테두리가 하얘짐)
  const mat = new THREE.ShaderMaterial({ uniforms: uni, defines: {}, extensions: { derivatives: true }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `attribute vec4 aP, aC, aF, aD; uniform float uTime; uniform vec3 uBall; uniform vec2 uCheer; varying vec2 vQ; varying vec3 vC, vF; varying vec4 vK;
void main() {
  float c = abs(aC.a - 0.5) < 0.1 ? 0.7 * max(uCheer.x, uCheer.y) : mix(uCheer.x, uCheer.y, aC.a), up = step(0.24 + 0.6 * aD.y, c), j = abs(sin(uTime * (4.6 + aD.y * 2.2) + aF.a));
  vec3 p = aP.xyz; p.y += j * c * 0.2 * (0.35 + up);
  vec3 e = normalize(vec3(cameraPosition.x - p.x, 0.0, cameraPosition.z - p.z)), s = vec3(e.z, 0.0, -e.x), b = uBall - p - vec3(0.0, 0.7, 0.0); float l = max(length(b), 0.5);
  p += s * (position.x * 0.33 * aP.w + (sin(uTime * (1.1 + aD.y) + aF.a) * 0.016 + sin(uTime * 7.0 + aF.a) * 0.03 * up) * position.y * 2.0); p.y += position.y * 1.32 * aP.w - 0.12;
  vQ = vec2((aD.x * 2.0 + up + 0.5 + position.x * 0.5) / 16.0, 0.5 + position.y * 0.5); vC = aC.rgb; vF = aF.rgb;
  vK = vec4(clamp(dot(b, s) / l, -1.0, 1.0) * 0.0066, clamp(b.y / l, -0.5, 0.8) * 0.014, aD.z * (0.8 + 0.2 * position.y), 0.05 + clamp((distance(cameraPosition, p) - 12.0) / 68.0, 0.0, 0.52)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D uTex; uniform vec3 uHaze; varying vec2 vQ; varying vec3 vC, vF; varying vec4 vK;
vec3 dye(vec3 t) { float w = min(t.r, min(t.g, t.b)); t -= w; return (vC * t.r + vF * t.g + vec3(0.2, 0.15, 0.3) * t.b + vec3(1.0, 0.98, 0.95) * w) / max(t.r + t.g + t.b + w, 0.2); }
void main() { vec4 t = texture2D(uTex, vQ);
#ifdef SOFT
  float a = clamp((t.a - 0.5) / max(fwidth(t.a), 0.001) + 0.5, 0.0, 1.0); if (a < 0.03) discard;
#else
  float a = 1.0; if (t.a < 0.5) discard;
#endif
  vec4 f = texture2D(uTex, vQ - vec2(vK.x, 0.5 + vK.y)); vec3 c = mix(dye(t.rgb), dye(f.rgb), smoothstep(0.3, 0.7, f.a)); gl_FragColor = vec4(mix(c * vK.z, uHaze, vK.w), a); }` });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = '구경꾼'; root.add(m); return { mesh: m, full };
}

// ---------- 깃발 줄: 관중석 꼭대기를 따라 ----------
function pennants(root, parts, uni) {
  const P = [], C = [], D = [], I = [], B = new Bag(), top = LOW + (ROWS - 1) * UP + 1.15, d = FIRST + ROWS * DEEP + 0.2; let n = 0, q = 0;
  for (const p of parts) {
    const L = p.len(d), spans = Math.max(1, Math.round(L / 6.4));
    for (let s = 0; s < spans; s++) {
      const [px, pz] = p.at(s / spans, d); B.tube(px, top, top + 1.75, pz, 0.05, 0.04, COL.white, 6); B.ball(px, top + 1.8, pz, [0.11, 0.11, 0.11], COL.gold, { seg: 7 });
      const m = Math.round(L / spans / 0.62); for (let i = 0; i < m; i++) {
        const at = k => { const f = k / m, [x, z] = p.at((s + f) / spans, d); return [x, top + 1.62 - Math.sin(f * Math.PI) * 0.6, z]; }, a = at(i + 0.1), b = at(i + 0.9), c = mix(SEATS[q++ % 5], COL.white, 0.12), z = (a[2] + b[2]) / 2, x = (a[0] + b[0]) / 2;
        for (const [v, w] of [[a, 0], [b, 0], [[x, (a[1] + b[1]) / 2 - 0.6, z], 1]]) { P.push(...v); C.push(...c); D.push(w, q * 0.7); } I.push(n, n + 1, n + 2); n += 3;
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 2)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: uni,
    vertexShader: 'attribute vec3 aC; attribute vec2 aD; uniform float uTime; varying vec3 vC; varying float vL; void main() { vec3 p = position; float w = sin(uTime * 2.6 + aD.y) * 0.6 + sin(uTime * 1.3 + aD.y * 0.4) * 0.4; p.xz += vec2(0.16, 0.13) * w * aD.x; p.y += abs(w) * 0.05 * aD.x; vC = aC; vL = 0.94 + 0.08 * w * aD.x; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'varying vec3 vC; varying float vL; void main() { gl_FragColor = vec4(vC * vL, 1.0); }' })); m.frustumCulled = false; m.name = '깃발 줄'; root.add(m, mesh(B));
}

// ---------- 바깥: 솜사탕 나무 · 언덕 · 하늘 ----------
const LEAF = [['#8fcfa6', '#c4ecc0'], ['#b7dc9a', '#e6f6bd'], ['#f3b3cb', '#ffe0ea'], ['#c3aee8', '#e8dcff'], ['#7fc4b2', '#b9eadb'], ['#ffd59a', '#fff0c9']].map(l => l.map(hex));
function outside(root, C) {
  const B = new Bag(), r = rng(9), mid = -C.net - 4;
  for (const [k, n] of [[0, 34], [1, 30]]) for (let i = 0; i < n; i++) {   // 관중석 뒤로 두 겹
    const a = (i + r() * 0.5 + k * 0.4) / n * TAU, x = Math.cos(a) * (27 + k * 8 + r() * 4), z = mid + Math.sin(a) * (36 + k * 8 + r() * 4); if (z > 12) continue; const h = 6.4 + r() * 3.4 + k * 1.6, [c, t] = LEAF[Math.floor(r() * LEAF.length)], w = 1.9 + r() * 0.9;
    B.tube(x, 0, h * 0.6, z, 0.34, 0.24, COL.bark, 6); B.ball(x, h * 0.72, z, [w, w * 1.05, w], c, { seg: 10, top: t, ao: 0.4 }); for (let j = 0; j < 3; j++) { const b = j / 3 * TAU + r(), s = w * (0.6 + r() * 0.16); B.ball(x + Math.cos(b) * w * 0.68, h * (0.62 + r() * 0.12), z + Math.sin(b) * w * 0.68, [s, s, s], c, { seg: 8, top: t, ao: 0.4 }); } B.ball(x + (r() - 0.5), h * 0.72 + w * 0.8, z, [w * 0.6, w * 0.58, w * 0.6], c, { seg: 8, top: t });
  }
  const far = [['#c9bfe8', '#e4dcf6'], ['#b3cdE6', '#dcebf7'], ['#a9d6c0', '#d8f0da'], ['#dcc3e4', '#f3e2f3']].map(l => l.map(hex));
  for (let i = 0; i < 22; i++) { const a = i / 22 * TAU + r() * 0.16, R = 92 + (i % 2) * 24 + r() * 10, [c, t] = far[i % 4], w = 24 + r() * 14; B.ball(Math.cos(a) * R, -3, mid + Math.sin(a) * R, [w, 13 + r() * 12 + (i % 2) * 6, w], c, { seg: 16, top: t, ao: 0 }); }
  const m = mesh(B); m.name = '나무와 언덕'; m.frustumCulled = false; root.add(m);
  // 하늘: 구름 그림을 두른 둥근 천장 (천천히 돎). 다른 것을 다 그린 뒤 남은 데만
  const c = canvas(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#86b6f2'); gr.addColorStop(0.26, '#b5d3fa'); gr.addColorStop(0.42, '#e3e6fb'); gr.addColorStop(0.5, '#fff0e2'); gr.addColorStop(1, '#ffe9d2'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const q = rng(5); for (let i = 0; i < 17; i++) { const x = (i + q() * 0.7) / 17 * w, y = h * (0.24 + q() * 0.18), s = 13 + q() * 20; for (const [col, dy, k] of [['rgba(206,196,238,0.55)', s * 0.22, 1], ['rgba(255,255,255,0.9)', 0, 0.94]]) for (const dx of [-w, 0, w]) for (let j = 0; j < 6; j++) { const a = j / 5 * 2 - 1; g.fillStyle = col; g.beginPath(); g.ellipse(x + dx + a * s * 1.9, y + dy - Math.cos(a * 1.4) * s * 0.42, s * k * (0.86 - Math.abs(a) * 0.34), s * k * (0.56 - Math.abs(a) * 0.2), 0, 0, 7); g.fill(); } }
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.BackSide, fog: false })); sky.position.y = -4; sky.renderOrder = 5; sky.name = '하늘'; root.add(sky); return sky;
}

// ---------- 코트 옆: 부엉이 심판과 높은 의자 · 긴 의자와 양산 · 펭귄 볼키즈 ----------
function chair(root, C, cast) {
  const G = new THREE.Group(), B = new Bag(), w = COL.white, v = COL.violet; G.position.set(-7.85, 0, -C.net); root.add(G);   // 부엉이는 네트 쪽(+x)을 봄
  for (const z of [-0.36, 0.36]) { B.tube(-0.5, 0, 1.72, z, 0.045, 0.045, w, 6, 0.12, 0); B.tube(0.5, 0, 1.72, z, 0.045, 0.045, w, 6, -0.12, 0); } for (let i = 0; i < 4; i++) { const y = 0.34 + i * 0.36, x = 0.5 - 0.12 * y / 1.72; B.box(x - 0.03, x + 0.03, y, y + 0.05, -0.36, 0.36, COL.wood); }
  B.box(-0.42, 0.42, 1.7, 1.8, -0.42, 0.42, v); B.box(-0.46, -0.38, 1.8, 2.5, -0.42, 0.42, v, w); for (const z of [-0.42, 0.36]) B.box(-0.4, 0.3, 2.08, 2.15, z, z + 0.06, w);
  B.tube(-0.42, 1.8, 3.62, 0.5, 0.035, 0.03, w, 6); B.shade(-0.1, 3.34, 3.86, 0.1, 1.12, TEAM[0][1], COL.white);
  const plum = hex('#c79a6c'), tuft = hex('#e0bb8d'), cream = hex('#fff4e0'), dark = hex('#3a3158'), beak = hex('#ffb057');
  B.ball(0, 2.18, 0, [0.31, 0.4, 0.31], plum, { seg: 14, top: tuft }); B.ball(0.1, 2.15, 0, [0.24, 0.32, 0.24], cream, { seg: 12 }); for (const z of [-0.12, 0.12]) B.ball(0.2, 1.83, z, [0.1, 0.05, 0.07], beak, { seg: 8 }); B.ball(0.31, 2.34, 0, [0.035, 0.07, 0.09], COL.gold, { seg: 8 });
  const seat = mesh(B); seat.castShadow = cast; G.add(seat);
  const H = new Bag(); H.ball(0, 0.24, 0, [0.33, 0.29, 0.33], plum, { seg: 16, top: tuft }); for (const z of [-1, 1]) { H.ball(0.2, 0.25, z * 0.13, [0.13, 0.15, 0.14], cream, { seg: 10 }); H.ball(0.3, 0.26, z * 0.125, [0.04, 0.075, 0.07], dark, { seg: 10 }); H.ball(0.335, 0.29, z * 0.105, [0.014, 0.022, 0.022], COL.white, { seg: 6 }); H.ball(-0.02, 0.5, z * 0.2, [0.07, 0.13, 0.05], plum, { seg: 8, roll: 0.1, tilt: z * 0.5 }); }
  H.ball(0.34, 0.17, 0, [0.07, 0.055, 0.045], beak, { seg: 8 }); H.ball(-0.01, 0.42, 0, [0.29, 0.15, 0.29], v, { seg: 14 }); H.ball(0.24, 0.4, 0, [0.2, 0.025, 0.2], COL.gold, { seg: 10 });
  const head = mesh(H); head.position.y = 2.42; head.castShadow = cast; G.add(head); const wings = [-1, 1].map(s => { const W = new Bag(); W.ball(0, -0.2, 0, [0.13, 0.28, 0.075], hex('#a97c52'), { seg: 10 }); const m = mesh(W); m.position.set(0.02, 2.38, s * 0.3); m.castShadow = cast; G.add(m); return m; });
  return { G, head, wings };
}
function side(root, cast) {   // 선수들이 쉬는 자리: 가까운 쪽이 P1, 먼 쪽이 P2
  const B = new Bag(), S = new Bag(), dim = [0, 0, 0], pool = (x, z, a, b) => { const c = S.v(x, 0.011, z, dim), e = []; for (let i = 0; i <= 20; i++) { const p = i / 20 * TAU; e.push(S.v(x + Math.cos(p) * a, 0.011, z + Math.sin(p) * b, dim)); } for (let i = 0; i < 20; i++) S.tri(c, e[i + 1], e[i]); };
  for (const [z, t] of [[-7.4, 0], [-16.4, 1]]) {
    const x = 8.95, c = TEAM[t][0], c2 = TEAM[t][3]; for (const q of [-0.95, 0.95]) { B.box(x - 0.2, x + 0.24, 0, 0.44, z + q - 0.05, z + q + 0.05, COL.white); } for (let i = 0; i < 3; i++) B.box(x - 0.24 + i * 0.16, x - 0.11 + i * 0.16, 0.44, 0.5, z - 1.15, z + 1.15, COL.wood); for (let i = 0; i < 2; i++) B.box(x + 0.24, x + 0.29, 0.66 + i * 0.2, 0.8 + i * 0.2, z - 1.15, z + 1.15, COL.wood);
    B.box(x - 0.26, x + 0.26, 0.5, 0.54, z - 0.98, z - 0.5, c, c2); B.box(x - 0.275, x - 0.255, 0.2, 0.54, z - 0.98, z - 0.5, c2);   // 수건
    B.tube(x, 0.5, 0.74, z + 0.1, 0.06, 0.055, c2, 8); B.tube(x, 0.74, 0.8, z + 0.1, 0.03, 0.03, c, 6); B.ball(x + 0.02, 0.62, z + 0.62, [0.17, 0.13, 0.22], c, { seg: 10, top: c2 });   // 물병 · 가방
    B.tube(x + 0.42, 0, 2.5, z, 0.045, 0.035, COL.white, 6); B.shade(x + 0.1, 2.24, 2.82, z, 1.5, c, COL.white); B.ball(x + 0.1, 2.86, z, [0.07, 0.07, 0.07], COL.gold, { seg: 7 }); pool(x + 0.02, z, 0.62, 1.4);
  }
  { const x = 8.9, z = -11.9; B.box(x - 0.34, x + 0.34, 0, 0.62, z - 0.34, z + 0.34, hex('#bfe6d6'), COL.white); for (let i = 0; i < 9; i++) B.ball(x - 0.2 + (i % 3) * 0.2, 0.67 + (i % 2) * 0.03, z - 0.2 + Math.floor(i / 3) * 0.2, [0.1, 0.1, 0.1], hex('#e4f26a'), { seg: 7 }); pool(x, z, 0.52, 0.5); }   // 공 바구니
  pool(-7.85, -11.885, 0.75, 0.62); const m = mesh(B); m.castShadow = cast; m.name = '쉬는 자리'; root.add(m); const s = new THREE.Mesh(S.geo(), new THREE.MeshBasicMaterial({ color: 0x2a1c4a, transparent: true, opacity: 0.17, depthWrite: false })); s.renderOrder = 1; root.add(s);
}
function penguin() {   // 앞은 +z
  const B = new Bag(), navy = hex('#6b78c4'), belly = hex('#fffaf2'), beak = hex('#ffa95c');
  B.ball(0, 0.3, 0, [0.22, 0.27, 0.2], navy, { seg: 12, top: hex('#7f8cd4') }); B.ball(0, 0.28, 0.06, [0.165, 0.22, 0.165], belly, { seg: 10 }); B.ball(0, 0.64, 0, [0.21, 0.2, 0.2], navy, { seg: 12, top: hex('#7f8cd4') }); for (const s of [-1, 1]) { B.ball(s * 0.075, 0.63, 0.115, [0.095, 0.11, 0.1], belly, { seg: 8 }); B.ball(s * 0.075, 0.66, 0.2, [0.024, 0.034, 0.02], hex('#352b4d'), { seg: 7 }); B.ball(s * 0.225, 0.33, 0, [0.045, 0.16, 0.09], navy, { seg: 8, roll: s * 0.35 }); B.ball(s * 0.09, 0.03, 0.07, [0.08, 0.035, 0.12], beak, { seg: 8 }); }
  B.ball(0, 0.6, 0.215, [0.05, 0.032, 0.06], beak, { seg: 7 }); B.ball(0, 0.75, -0.01, [0.2, 0.11, 0.19], COL.gold, { seg: 12 }); B.ball(0, 0.735, 0.17, [0.13, 0.02, 0.13], COL.white, { seg: 8 }); return B.geo();
}
const POSTS = [[-7.1, -10.9], [7.3, -12.9], [-8.7, -28.6], [8.7, -28.6], [9.1, -3]];   // 볼키즈가 기다리는 자리 (네트 양옆 · 뒤쪽 두 구석 · 앞쪽 오른편)

// ---------- 꽃가루 ----------
function confetti(root, uni) {
  const r = rng(12), n = 460, g = new THREE.InstancedBufferGeometry(), A = new Float32Array(n * 4), C = new Float32Array(n * 3), cols = [...SEATS, TEAM[0][0], TEAM[1][0], COL.gold]; for (let i = 0; i < n; i++) { A.set([(r() - 0.5) * 12, r(), -8 + r() * 9, r() * TAU], i * 4); C.set(cols[i % cols.length], i * 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: uni, vertexShader: 'attribute vec4 aP; attribute vec3 aC; uniform float uParty; varying vec3 vC; void main() { float t = uParty * (0.24 + 0.07 * fract(aP.w * 7.3)) - aP.y * 0.9, k = fract(t), a = uParty * (2.0 + fract(aP.w * 3.1) * 3.0) + aP.w; vec3 p = vec3(aP.x + sin(a * 0.4) * 0.5, 7.2 - k * 7.4, aP.z), q = vec3(position.x * cos(a), position.y * cos(a * 0.7), position.x * sin(a)) * vec3(0.085, 0.055, 0.085) * step(0.0, t); vC = aC * (0.86 + 0.16 * abs(cos(a * 0.7))); gl_Position = projectionMatrix * viewMatrix * vec4(p + q, 1.0); }',
    fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }' })); m.frustumCulled = false; m.visible = false; m.name = '꽃가루'; root.add(m); return m;
}

function make(C, lite) {
  paint = paint || new THREE.MeshBasicMaterial({ vertexColors: true });
  const root = new THREE.Group(), parts = ring(C), uni = { uTime: { value: 0 }, uBall: { value: new THREE.Vector3(0, 1, -C.net) }, uCheer: { value: new THREE.Vector2(0.08, 0.08) }, uHaze: { value: new THREE.Vector3(0.87, 0.83, 0.95) }, uParty: { value: 0 } };
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(150, 40), new THREE.MeshBasicMaterial({ color: 0xa6cf98 })); lawn.rotation.x = -Math.PI / 2; lawn.position.set(0, -0.06, -C.net); root.add(lawn);
  stands(root, parts); const sign = boards(root, parts), fans = crowd(root, parts, uni, lite); pennants(root, parts, uni); const sky = outside(root, C), judge = chair(root, C, true); side(root, true); const rain = confetti(root, uni);
  const body = penguin(), kids = POSTS.map(([x, z], i) => { const m = new THREE.Mesh(body, paint); m.position.set(x, 0, z); m.castShadow = true; m.name = '볼키즈'; root.add(m); return { m, home: [x, z], x, z, yaw: x < 0 ? 1.2 : -1.2, go: false, hop: i * 1.7, step: 0 }; });
  let time = 0, look = 0, arm = [0, 0], flash = 0;
  return { root, kids, judge, fans, uni, sky, rain,
    detail(k, soft) { fans.mesh.geometry.instanceCount = Math.max(1, Math.round(fans.full * k)); const m = fans.mesh.material; if (!!m.defines.SOFT !== !!soft) { if (soft) m.defines.SOFT = 1; else delete m.defines.SOFT; m.alphaToCoverage = !!soft; m.needsUpdate = true; } },
    tick(dt, { ball = null, cheer = [0, 0], call = 0, fetch = null, party = false } = {}) {
      time += dt; uni.uTime.value = time % 3600; const ease = r => 1 - Math.exp(-dt * r), at = uni.uBall.value, to = ball || { x: 0, y: 1, z: -C.net }; at.x += (to.x - at.x) * ease(9); at.y += (to.y - at.y) * ease(9); at.z += (to.z - at.z) * ease(9);
      const c = uni.uCheer.value; c.x += (cheer[0] - c.x) * ease(cheer[0] > c.x ? 9 : 2.2); c.y += (cheer[1] - c.y) * ease(cheer[1] > c.y ? 9 : 2.2);
      sky.rotation.y = time * 0.004; sign.tex.offset.x = (time * 0.012) % 1; flash = Math.max(c.x, c.y); sign.mat.color.setRGB(0.9 + 0.1 * flash, 0.88 + 0.12 * flash, 1);
      // 부엉이: 공을 따라 고개를 돌리고, 점수가 나면 딴 쪽 날개를 들어 알림 (P1은 카메라 쪽 +z · P2는 먼 쪽)
      const j = judge.G.position, yaw = clamp(Math.atan2(-(at.z - j.z), Math.max(0.6, at.x - j.x)), -1.35, 1.35); look += (yaw - look) * ease(11); judge.head.rotation.set(0, look, clamp((at.y - 2.6) * 0.09, -0.15, 0.4));
      [-1, 1].forEach((s, i) => { arm[i] += ((call === (s > 0 ? 1 : -1) ? 1 : 0) - arm[i]) * ease(12); judge.wings[i].rotation.x = -s * (0.12 + arm[i] * 1.75); });
      // 볼키즈: 점수가 나면 가장 가까운 한 마리가 뒤뚱뒤뚱 공을 주우러 갔다가, 다음 서브가 시작되면 제자리로
      let near = null; if (fetch) { let best = 9; for (const k of kids) { const d = Math.hypot(k.home[0] - fetch.x, k.home[1] - fetch.z); if (d < best && (k.home[1] + C.net) * (fetch.z + C.net) > 0) { best = d; near = k; } } near = kids.find(k => k.go) || near; }   // 네트를 뚫고 가지 않게 공과 같은 쪽에서만
      for (const k of kids) {
        k.go = k === near; const tx = k.go ? fetch.x - Math.sign(fetch.x - k.home[0]) * 0.34 : k.home[0], tz = k.go ? fetch.z : k.home[1], dx = tx - k.x, dz = tz - k.z, d = Math.hypot(dx, dz), v = Math.min(d, 7 * dt), run = d > 0.06; if (run) { k.x += dx / d * v; k.z += dz / d * v; k.step += dt * 17; }
        const face = run ? Math.atan2(dx, dz) : Math.atan2(at.x - k.x, at.z - k.z); let e = face - k.yaw; e -= Math.round(e / TAU) * TAU; k.yaw += e * ease(10); const joy = Math.max(c.x, c.y);
        k.m.position.set(k.x, run ? Math.abs(Math.sin(k.step)) * 0.06 : Math.abs(Math.sin(time * 6 + k.hop)) * 0.16 * clamp((joy - 0.3) * 2, 0, 1), k.z); k.m.rotation.set(0, k.yaw, run ? Math.sin(k.step) * 0.16 : 0);
      }
      if (party !== rain.visible) { rain.visible = party; uni.uParty.value = 0; } if (party) uni.uParty.value += dt;
    } };
}
N.court = { make, EDGE, BACK };
})();
