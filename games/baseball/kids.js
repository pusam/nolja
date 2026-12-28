/* ============================================================
 * 별밤 야구 — 선수들 (동물 친구 여덟 가지 × 털 색 둘 = 열여섯, 포수는 로봇). 모양 · 뼈대 · 몸짓
 *
 *  한 선수 = 한 덩어리(그리기 한 번). 꼭짓점마다 '몇 번째 뼈'인지 적어 두고 셰이더가 뼈 16개의 자리로 옮김
 *  몸짓은 '손과 발이 어디 있나'로만 적고, 팔꿈치와 무릎은 길이에 맞춰 저절로 정해짐 (그래서 방망이가 손을, 손이 조이콘을 그대로 따라감)
 *
 *  몸 기준 자리: +x 그 선수의 왼손 쪽 · +y 위 · +z 앞. 세상 자리: 야구장 (x 오른쪽, y 외야 쪽, h 높이) → three의 (x, h, -y)
 *  kid(n) → 덩어리(BufferGeometry, 한 번만 만들어 둠)   new Body(n)  { mesh, set({ side 팀, alt 둘째 털, bat, glove }), place(x, y, h, dir), pose(배열), hand(왼/오) → 손 자리, tip() 방망이 끝 }
 *  POSE.xxx(…)  몸짓 배열  mix(a, b, k) 섞기 · mirror(a) 좌우 뒤집기
 *  BB.wear = 'gym'  모자 대신 머리띠, 유니폼 대신 반팔 반바지 (동물 운동회가 씀. 몸을 처음 만들기 전에 정함)
 * ============================================================ */
(() => {
  'use strict';
  const BB = window.BB = window.BB || {}, THREE = window.THREE, { hex, u, V3 } = window.ND.gfx;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const { KIDS, TEAMS } = BB;
  const BONES = 16, HIP = 0, CHEST = 1, HEAD = 2, UAL = 3, FAL = 4, UAR = 5, FAR = 6, THL = 7, SHL = 8, THR = 9, SHR = 10, TAIL = 11, EYES = 12, EARS = 13, BAT = 14, GLOVE = 15;
  const ARM = [0.185, 0.2], LEG = [0.205, 0.205], SHOULDER = [0.185, 0.2, 0], THIGH = [0.095, -0.02, 0], CHEST_Y = 0.11, NECK_Y = 0.3, BAT_LEN = 0.78;
  // 색 종류: 0 그대로 · 1 팀 색 · 2 팀 둘째 색 · 3 털 · 4 밝은 털 · 5 빛남 · 6 바지 · 7 달 무늬 · 8 별 무늬
  const RAW = 0, TEAM = 1, TRIM = 2, FUR = 3, PALE = 4, GLOW = 5, PANTS = 6, MOON = 7, STAR = 8;

  // ---------- 모양 빚기 ----------
  const E = new THREE.Euler(), QQ = new THREE.Quaternion(), MM = new THREE.Matrix4(), NM = new THREE.Matrix3(), VV = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), VP = new THREE.Vector3();
  const PRIM = {}, prim = (name, make) => PRIM[name] || (PRIM[name] = make());
  let fine = 1; const seg = n => Math.max(5, Math.round(n * fine));   // 약한 기기에서는 성기게 (detail)
  const ball = (a = 12, b = 8) => prim(`s${a}.${b}`, () => new THREE.SphereGeometry(1, seg(a), Math.max(4, Math.round(b * fine)))), tubeG = (r, l, a = 8) => prim(`c${r}.${l}.${a}`, () => new THREE.CapsuleGeometry(r, l, 2, a)), cone = (r, h, a = 10) => prim(`k${r}.${h}.${a}`, () => new THREE.ConeGeometry(r, h, a)), box = () => prim('box', () => new THREE.BoxGeometry(1, 1, 1)), ring = (R, r, a = 14, arc = Math.PI * 2) => prim(`t${R}.${r}.${a}.${arc}`, () => new THREE.TorusGeometry(R, r, 4, Math.max(5, Math.round(a * 0.75)), arc)), can = (a, b, h, n = 12) => prim(`y${a}.${b}.${h}.${n}`, () => new THREE.CylinderGeometry(a, b, h, n)), dome = (th = Math.PI / 2, a = 16) => prim(`d${th}.${a}`, () => new THREE.SphereGeometry(1, a, 6, 0, Math.PI * 2, 0, th));
  class Mold {
    constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.i = []; }
    // g 모양, part 뼈, at 자리, size 크기(수 또는 셋), rot 돌림, col 색, key 색 종류, gloss 반들거림
    add(g, part, at, size, col, key = RAW, rot = null, gloss = 0.1) {
      E.set(...(rot || [0, 0, 0])); QQ.setFromEuler(E); const s = typeof size === 'number' ? [size, size, size] : size; MM.compose(VP.set(...at), QQ, VV.set(...s)); NM.getNormalMatrix(MM); const P = g.attributes.position, N = g.attributes.normal, base = this.p.length / 3, c = typeof col === 'string' ? hex(col) : col || [1, 1, 1];
      for (let j = 0; j < P.count; j++) { VV.fromBufferAttribute(P, j).applyMatrix4(MM); this.p.push(VV.x, VV.y, VV.z); VV.fromBufferAttribute(N, j).applyMatrix3(NM).normalize(); this.n.push(VV.x, VV.y, VV.z); this.c.push(c[0], c[1], c[2], key); this.k.push(part, gloss); }
      const I = g.index; if (I) for (let j = 0; j < I.count; j++) this.i.push(base + I.getX(j)); else for (let j = 0; j < P.count; j++) this.i.push(base + j); return this;
    }
    geo() { const g = new THREE.BufferGeometry(), at = (k, v, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); at('position', this.p, 3); at('normal', this.n, 3); at('aC', this.c, 4); at('aP', this.k, 2); g.setIndex(this.i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; }
  }
  // 다섯 모 별 · 초승달 (납작한 무늬)
  const starG = () => prim('star', () => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.45 : 1, a = Math.PI / 2 + i * Math.PI / 5; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: false }); });
  const moonG = () => prim('moon', () => { const s = new THREE.Shape(), n = 14; for (let i = 0; i <= n; i++) { const a = -2.1 + 4.2 * i / n; s[i ? 'lineTo' : 'moveTo'](Math.cos(a), Math.sin(a)); } for (let i = n; i >= 0; i--) { const a = -1.75 + 3.5 * i / n; s.lineTo(-0.38 + Math.cos(a) * 0.88 * 0.93, Math.sin(a) * 0.88); } return new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: false }); });

  function gym(M) {   // 운동회 차림: 반팔 · 반바지 · 맨 팔다리
    M.add(ball(14, 10), HIP, [0, 0, 0], [0.168, 0.125, 0.148], null, PANTS); M.add(ring(0.16, 0.013, 18), HIP, [0, 0.082, 0], [1, 1, 0.9], null, TRIM, [Math.PI / 2, 0, 0], 0.2);
    M.add(ball(16, 12), CHEST, [0, 0.1, 0], [0.187, 0.187, 0.157], null, TEAM); for (const s of [-1, 1]) M.add(ball(8, 6), CHEST, [s * 0.15, 0.185, 0], [0.077, 0.067, 0.077], null, TEAM); M.add(ring(0.095, 0.017, 14), CHEST, [0, 0.262, 0.005], 1, null, TRIM, [Math.PI / 2, 0, 0]);
    M.add(starG(), CHEST, [0, 0.125, -0.15], [0.062, 0.062, 0.05], null, TRIM, [0, Math.PI, 0], 0.3); M.add(starG(), CHEST, [0, 0.135, 0.146], [0.05, 0.05, 0.05], null, TRIM, [-0.12, 0, 0], 0.3);
    for (const [ua, fa] of [[UAL, FAL], [UAR, FAR]]) { M.add(tubeG(0.057, 0.07, 9), ua, [0, -0.05, 0], 1, null, TEAM); M.add(ring(0.053, 0.012, 12), ua, [0, -0.115, 0], 1, null, TRIM, [Math.PI / 2, 0, 0]); M.add(tubeG(0.044, 0.1, 8), ua, [0, -0.12, 0], 1, null, FUR); M.add(tubeG(0.043, 0.13, 8), fa, [0, -0.09, 0], 1, null, FUR); M.add(ball(10, 8), fa, [0, -0.2, 0], [0.062, 0.06, 0.062], null, FUR); }
    for (const [th, sh] of [[THL, SHL], [THR, SHR]]) { M.add(tubeG(0.074, 0.08, 9), th, [0, -0.075, 0], 1, null, PANTS); M.add(ring(0.068, 0.011, 12), th, [0, -0.145, 0], 1, null, TRIM, [Math.PI / 2, 0, 0]); M.add(tubeG(0.05, 0.1, 8), th, [0, -0.13, 0], 1, null, FUR); M.add(tubeG(0.047, 0.11, 8), sh, [0, -0.08, 0], 1, null, FUR); M.add(ring(0.049, 0.013, 10), sh, [0, -0.15, 0], 1, '#ffffff', RAW, [Math.PI / 2, 0, 0]); M.add(ball(10, 7), sh, [0, -0.205, 0.04], [0.07, 0.052, 0.11], '#ffffff', RAW, null, 0.4); M.add(ball(8, 5), sh, [0, -0.232, 0.04], [0.072, 0.022, 0.112], '#ff7a4d'); M.add(ball(6, 5), sh, [0, -0.172, 0.075], [0.034, 0.02, 0.04], null, TEAM); }
  }
  function band(M, y = 0.1) {   // 머리띠: 뒤에서 묶고 두 끝이 나풀 (귀와 같은 뼈라 달리면 뒤로 날림)
    M.add(can(0.955, 1.01, 1, 22), HEAD, [0, 0.262 + y, -0.004], [0.29, 0.056, 0.279], null, TEAM, [-0.13, 0, 0], 0.15); M.add(can(0.985, 1.012, 1, 22), HEAD, [0, 0.262 + y, -0.004], [0.2905, 0.014, 0.2795], null, TRIM, [-0.13, 0, 0]); M.add(ball(8, 6), HEAD, [0, 0.215 + y, -0.282], [0.04, 0.036, 0.03], null, TEAM);
    for (const s of [-1, 1]) M.add(box(), EARS, [s * 0.035, -0.225 + y, -0.302], [0.046, 0.17, 0.012], null, TEAM, [0.34, 0, s * 0.24]);
  }
  function trunk(M, o = {}) {   // 몸통 · 팔 · 다리 (모두 같은 유니폼)
    if (BB.wear === 'gym') return gym(M); const skin = o.skin || [1, 1, 1], paw = o.paw === undefined ? FUR : o.paw;
    M.add(ball(14, 10), HIP, [0, 0, 0], [0.165, 0.125, 0.145], null, PANTS); M.add(ring(0.158, 0.014, 18), HIP, [0, 0.085, 0], [1, 1, 0.9], '#20233a', RAW, [Math.PI / 2, 0, 0], 0.4); M.add(ball(6, 5), HIP, [0, 0.085, 0.145], 0.02, '#ffe27a', RAW, null, 0.9);
    M.add(ball(16, 12), CHEST, [0, 0.1, 0], [0.185, 0.185, 0.155], null, TEAM); for (const s of [-1, 1]) M.add(ball(8, 6), CHEST, [s * 0.15, 0.185, 0], [0.075, 0.065, 0.075], null, TEAM);
    M.add(ring(0.095, 0.017, 14), CHEST, [0, 0.262, 0.005], 1, null, TRIM, [Math.PI / 2, 0, 0]); for (let i = 0; i < 3; i++) M.add(ball(6, 4), CHEST, [0, 0.19 - i * 0.062, 0.137 + Math.sin(i * 1.2) * 0.013], [0.012, 0.012, 0.008], '#ffffff');
    for (const [g, k] of [[moonG(), MOON], [starG(), STAR]]) { M.add(g, CHEST, [k === MOON ? -0.006 : 0, 0.115, -0.146], [0.066, 0.066, 0.05], null, k, [0, Math.PI, 0], 0.3); M.add(g, CHEST, [0.082, 0.155, 0.122], [0.026, 0.026, 0.04], null, k, [-0.1, 0.45, 0], 0.3); }
    for (const [ua, fa] of [[UAL, FAL], [UAR, FAR]]) { M.add(tubeG(0.052, 0.12, 9), ua, [0, -0.075, 0], 1, null, TEAM); M.add(ring(0.052, 0.012, 12), ua, [0, -0.145, 0], 1, null, TRIM, [Math.PI / 2, 0, 0]); M.add(tubeG(0.043, 0.13, 8), fa, [0, -0.09, 0], 1, skin, paw); M.add(ball(10, 8), fa, [0, -0.2, 0], [0.062, 0.06, 0.062], skin, paw); }
    for (const [th, sh] of [[THL, SHL], [THR, SHR]]) { M.add(tubeG(0.066, 0.12, 9), th, [0, -0.09, 0], 1, null, PANTS); M.add(tubeG(0.05, 0.11, 9), sh, [0, -0.08, 0], 1, null, TEAM); M.add(ring(0.055, 0.012, 12), sh, [0, -0.045, 0], 1, null, TRIM, [Math.PI / 2, 0, 0]); M.add(ball(10, 7), sh, [0, -0.205, 0.04], [0.068, 0.05, 0.108], '#ffffff', RAW, null, 0.5); M.add(ball(8, 5), sh, [0, -0.232, 0.04], [0.07, 0.022, 0.11], '#2a2f4a'); }
    // 방망이 (잡는 데가 0, 위로 뻗음) · 글러브 (왼손)
    M.add(can(0.036, 0.017, 0.62, 12), BAT, [0, 0.38, 0], 1, '#d9a05b', RAW, null, 0.55); M.add(ball(12, 7), BAT, [0, 0.69, 0], [0.036, 0.024, 0.036], '#d9a05b', RAW, null, 0.55); M.add(can(0.0185, 0.0185, 0.2, 8), BAT, [0, 0.02, 0], 1, '#262a45'); M.add(ball(8, 6), BAT, [0, -0.085, 0], [0.027, 0.015, 0.027], '#d9a05b', RAW, null, 0.5); M.add(ring(0.0345, 0.005, 14), BAT, [0, 0.52, 0], 1, null, TRIM, [Math.PI / 2, 0, 0], 0.6);
    M.add(ball(10, 8), GLOVE, [0, -0.03, 0.012], [0.105, 0.115, 0.062], '#9a5a2c', RAW, null, 0.35); for (let i = 0; i < 4; i++) M.add(tubeG(0.024, 0.075, 6), GLOVE, [(i - 1.5) * 0.047, -0.125 + Math.abs(i - 1.5) * 0.012, 0.018], 1, '#a9662f', RAW, [0, 0, (i - 1.5) * 0.2], 0.35); M.add(tubeG(0.026, 0.06, 6), GLOVE, [-0.105, -0.05, 0.03], 1, '#a9662f', RAW, [0, 0, -0.9], 0.35); M.add(ball(8, 6), GLOVE, [0, -0.05, 0.05], [0.066, 0.075, 0.03], '#6f3d1c');
  }
  function cap(M, y = 0.1, brim = true) {   // 야구 모자
    if (BB.wear === 'gym') return band(M, y);
    M.add(dome(Math.PI * 0.5, 16), HEAD, [0, 0.27 + y, -0.012], [0.305, 0.232, 0.302], null, TEAM, [-0.1, 0, 0], 0.35); M.add(can(1, 1, 1, 16), HEAD, [0, 0.268 + y, -0.012], [0.299, 0.014, 0.296], '#232848', RAW, [-0.1, 0, 0]); if (brim) M.add(ball(14, 6), HEAD, [0, 0.285 + y, 0.29], [0.18, 0.016, 0.135], null, TRIM, [0.2, 0, 0], 0.35); M.add(ball(6, 5), HEAD, [0, 0.5 + y, -0.035], [0.03, 0.02, 0.03], null, TRIM);
    for (const [g, k] of [[moonG(), MOON], [starG(), STAR]]) M.add(g, HEAD, [0, 0.375 + y, 0.262], [0.052, 0.052, 0.05], null, k, [-0.52, 0, 0], 0.4);
  }
  function eyes(M, o = {}) {   // 눈은 따로 움직임 (깜박임 · 웃는 눈)
    const x = o.x || 0.112, y = o.y || 0.245, z = o.z || 0.262, r = o.r || 0.043, c = o.c || '#1d1a33'; for (const s of [-1, 1]) { M.add(ball(10, 8), EYES, [s * x, y, z], [r, r * 1.32, r * 0.55], c, RAW, [0, s * 0.35, 0], 1); M.add(ball(6, 5), EYES, [s * x + 0.014, y + r * 0.55, z + r * 0.45], [r * 0.34, r * 0.38, 0.01], '#ffffff', GLOW); M.add(ball(5, 4), EYES, [s * x - 0.013, y - r * 0.5, z + r * 0.5], [r * 0.18, r * 0.2, 0.008], '#cfe0ff', GLOW); }
    if (o.blush !== false) for (const s of [-1, 1]) M.add(ball(8, 5), HEAD, [s * 0.185, 0.165, 0.222], [0.042, 0.026, 0.02], '#ff9db0', RAW, [0, s * 0.7, 0]);
  }
  // 머리 겉에 붙인 무늬: 얼굴 앞에서 좌우 yaw · 위아래 pit만큼 돌아간 자리에 납작하게 (공처럼 튀어나오지 않게)
  const patch = (M, S, yaw, pit, w, h, col, key = RAW, out = 0.012, roll = 0) => { const d = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)], n = d.map((v, i) => v / S[i]), l = Math.hypot(n[0], n[1], n[2]), t = 0.05, q = i => S[i] * d[i] - n[i] / l * (t - out); M.add(ball(14, 9), HEAD, [q(0), 0.255 + q(1), q(2)], [w, h, t], col, key, [Math.atan2(-n[1] / l, n[2] / l), Math.asin(clamp(n[0] / l, -1, 1)), roll]); };
  const headBall = (M, k = FUR, s = [0.292, 0.268, 0.278]) => M.add(ball(20, 13), HEAD, [0, 0.255, 0], s, null, k);
  const smile = (M, y = 0.118, z = 0.282, w = 0.03) => { for (const s of [-1, 1]) M.add(ring(w, 0.0065, 8, Math.PI), HEAD, [s * w, y, z], 1, '#2a2238', RAW, [0.12, 0, Math.PI]); };
  const nose = (M, col, y = 0.168, z = 0.302, s = [0.024, 0.017, 0.016]) => M.add(ball(8, 6), HEAD, [0, y, z], s, col, RAW, null, 1);
  const LOOK = {
    rabbit(M) { headBall(M); M.add(ball(10, 8), HEAD, [0, 0.145, 0.235], [0.092, 0.062, 0.056], null, PALE); eyes(M); nose(M, '#ff8fa8', 0.178, 0.292); smile(M, 0.135, 0.29, 0.024); for (const s of [-1, 1]) { M.add(tubeG(0.055, 0.26, 10), EARS, [s * 0.125, 0.2, -0.02], [1, 1, 0.62], null, FUR, [-0.12, 0, -s * 0.2]); M.add(tubeG(0.03, 0.21, 8), EARS, [s * 0.127, 0.2, 0.012], [1, 1, 0.5], null, PALE, [-0.12, 0, -s * 0.2]); } M.add(ball(10, 8), TAIL, [0, 0, -0.05], 0.078, null, FUR); cap(M); },
    fox(M) { headBall(M, FUR, [0.3, 0.262, 0.275]); for (const s of [-1, 1]) { patch(M, [0.3, 0.262, 0.275], s * 0.72, -0.4, 0.14, 0.1, null, PALE, 0.014, s * 0.3); M.add(cone(0.1, 0.27, 10), EARS, [s * 0.185, 0.145, -0.01], [1, 1, 0.55], null, FUR, [0, 0, -s * 0.28]); M.add(cone(0.06, 0.17, 8), EARS, [s * 0.184, 0.135, 0.028], [1, 1, 0.5], '#4a2a2a', RAW, [0, 0, -s * 0.28]); } M.add(ball(10, 8), HEAD, [0, 0.142, 0.262], [0.07, 0.052, 0.085], null, PALE); eyes(M, { x: 0.12, y: 0.25 }); nose(M, '#2a2030', 0.168, 0.34); smile(M, 0.118, 0.31, 0.022); M.add(ball(12, 10), TAIL, [0, 0.05, -0.17], [0.095, 0.1, 0.19], null, FUR, [0.5, 0, 0]); M.add(ball(10, 8), TAIL, [0, 0.145, -0.3], [0.07, 0.075, 0.095], null, PALE, [0.6, 0, 0]); cap(M); },
    bear(M) { headBall(M, FUR, [0.302, 0.272, 0.282]); for (const s of [-1, 1]) { M.add(ball(12, 9), EARS, [s * 0.225, 0.045, -0.02], [0.098, 0.098, 0.055], null, FUR); M.add(ball(9, 7), EARS, [s * 0.225, 0.045, 0.022], [0.06, 0.06, 0.032], null, PALE); } M.add(ball(12, 9), HEAD, [0, 0.15, 0.238], [0.105, 0.078, 0.072], null, PALE); eyes(M, { r: 0.038 }); nose(M, '#2a2030', 0.188, 0.302, [0.034, 0.024, 0.02]); smile(M, 0.13, 0.302, 0.024); [[-0.2, 0.2], [-0.165, 0.245], [-0.15, 0.295], [-0.1, 0.315], [-0.095, 0.265]].forEach(([x, y], i) => M.add(ball(5, 4), HEAD, [x * 1.02 - 0.02, y + 0.012, Math.sqrt(Math.max(0, 0.083 - x * x)) * 0.94], 0.0105, '#ffe98a', GLOW)); M.add(ball(9, 7), TAIL, [0, 0, -0.03], 0.058, null, FUR); cap(M); },
    cat(M) { headBall(M, FUR, [0.3, 0.256, 0.272]); for (const s of [-1, 1]) { M.add(cone(0.105, 0.24, 10), EARS, [s * 0.185, 0.125, -0.01], [1, 1, 0.55], null, FUR, [0, 0, -s * 0.24]); M.add(cone(0.064, 0.155, 8), EARS, [s * 0.184, 0.115, 0.03], [1, 1, 0.5], '#ff9db0', RAW, [0, 0, -s * 0.24]); M.add(ball(9, 7), HEAD, [s * 0.038, 0.142, 0.258], [0.05, 0.038, 0.04], null, PALE); for (const k of [-1, 0, 1]) M.add(box(), HEAD, [s * 0.235, 0.152 + k * 0.022, 0.195], [0.13, 0.0045, 0.0045], '#ffffff', RAW, [0, s * 0.35, s * k * 0.16]); } eyes(M, { c: '#1b2a1f', r: 0.044, x: 0.118 }); nose(M, '#ff8fa8', 0.17, 0.294, [0.019, 0.013, 0.014]); smile(M, 0.127, 0.295, 0.02); M.add(moonG(), HEAD, [0, 0.31, 0.255], [0.032, 0.032, 0.05], '#ffe98a', GLOW, [-0.35, 0, 0]); for (let i = 0; i < 6; i++) { const a = i / 5; M.add(ball(8, 6), TAIL, [0, 0.03 + Math.sin(a * 1.9) * 0.2, -0.05 - a * 0.22 + a * a * 0.06], [0.034, 0.042, 0.05], null, i > 4 ? PALE : FUR); } cap(M); },
    owl(M) { headBall(M, FUR, [0.302, 0.268, 0.272]); for (const s of [-1, 1]) { M.add(ball(14, 10), HEAD, [s * 0.108, 0.24, 0.182], [0.118, 0.122, 0.1], null, PALE); M.add(cone(0.072, 0.26, 7), EARS, [s * 0.21, 0.115, -0.02], [1, 1, 0.5], null, FUR, [-0.1, 0, -s * 0.55]); } eyes(M, { x: 0.108, y: 0.245, z: 0.278, r: 0.052, blush: false }); for (const s of [-1, 1]) M.add(ring(0.066, 0.007, 16), EYES, [s * 0.108, 0.245, 0.278], 1, '#ffd35a', RAW, [0, s * 0.35, 0], 0.7); M.add(cone(0.036, 0.075, 8), HEAD, [0, 0.172, 0.302], [1, 1, 0.9], '#ffb13b', RAW, [Math.PI * 0.86, 0, 0], 0.6); for (const s of [-1, 0, 1]) M.add(ball(8, 6), TAIL, [s * 0.05, -0.02, -0.1], [0.04, 0.02, 0.1], null, FUR, [0.4, s * 0.35, 0]); cap(M); },
    penguin(M) { headBall(M, FUR, [0.296, 0.27, 0.278]); const S = [0.296, 0.27, 0.278]; for (const s of [-1, 1]) patch(M, S, s * 0.36, -0.02, 0.125, 0.15, null, PALE, 0.013); patch(M, S, 0, -0.42, 0.19, 0.115, null, PALE, 0.015); for (const s of [-1, 1]) patch(M, S, s * 0.62, -0.4, 0.11, 0.1, null, PALE, 0.012); eyes(M, { x: 0.105, y: 0.25, z: 0.262, r: 0.038 }); M.add(cone(0.046, 0.1, 9), HEAD, [0, 0.168, 0.322], [1.15, 1, 0.62], '#ffa53b', RAW, [Math.PI / 2, 0, 0], 0.7); M.add(ball(9, 7), TAIL, [0, -0.03, -0.06], [0.06, 0.025, 0.09], null, FUR, [-0.3, 0, 0]); cap(M); },
    raccoon(M) { headBall(M, FUR, [0.305, 0.26, 0.274]); for (const s of [-1, 1]) { M.add(ball(12, 9), HEAD, [s * 0.118, 0.232, 0.19], [0.112, 0.07, 0.09], '#2c2f40', RAW, [0, 0, -s * 0.35]); M.add(ball(10, 8), EARS, [s * 0.215, 0.065, -0.015], [0.085, 0.098, 0.05], null, FUR); M.add(ball(8, 6), EARS, [s * 0.215, 0.068, 0.022], [0.052, 0.062, 0.03], '#2c2f40'); M.add(ball(10, 8), HEAD, [s * 0.11, 0.325, 0.2], [0.08, 0.026, 0.06], null, PALE, [0, 0, -s * 0.3]); } M.add(ball(10, 8), HEAD, [0, 0.145, 0.248], [0.086, 0.062, 0.075], null, PALE); eyes(M, { r: 0.036, z: 0.272, c: '#0f1020' }); nose(M, '#1d1a2a', 0.176, 0.32, [0.028, 0.02, 0.018]); smile(M, 0.122, 0.308, 0.022); for (let i = 0; i < 5; i++) M.add(ball(10, 7), TAIL, [0, 0.03 + i * 0.042, -0.06 - i * 0.055], [0.076 - i * 0.004, 0.076 - i * 0.004, 0.046], i % 2 ? '#2c2f40' : null, i % 2 ? RAW : FUR, [0.65, 0, 0]); cap(M); },
    dog(M) { headBall(M, FUR, [0.294, 0.264, 0.276]); for (const s of [-1, 1]) M.add(ball(12, 9), EARS, [s * 0.292, -0.105, 0.01], [0.06, 0.15, 0.095], s > 0 ? '#a9713d' : null, s > 0 ? RAW : FUR, [0, 0, s * 0.18]); M.add(ball(10, 8), HEAD, [0.112, 0.252, 0.196], [0.088, 0.092, 0.082], '#a9713d'); M.add(ball(12, 9), HEAD, [0, 0.146, 0.25], [0.092, 0.066, 0.076], null, PALE); eyes(M, { r: 0.041 }); nose(M, '#2a2030', 0.186, 0.318, [0.034, 0.024, 0.02]); smile(M, 0.128, 0.316, 0.024); M.add(ball(8, 6), HEAD, [0, 0.098, 0.305], [0.022, 0.026, 0.012], '#ff8fa8', RAW, [0.25, 0, 0]); for (let i = 0; i < 4; i++) M.add(ball(9, 7), TAIL, [0, 0.05 + i * 0.042, -0.05 - Math.sin(i * 0.9) * 0.03], 0.052 - i * 0.006, null, i > 2 ? PALE : FUR); cap(M); },
    // 포수 로봇: 네모난 머리에 불 켜진 얼굴
    robot(M) { M.add(ball(18, 14), HEAD, [0, 0.25, 0], [0.285, 0.25, 0.262], '#dfe6f5', RAW, null, 0.7); M.add(ball(16, 12), HEAD, [0, 0.25, 0.055], [0.232, 0.178, 0.225], '#10152e', RAW, null, 1); for (const s of [-1, 1]) { M.add(ball(10, 8), EYES, [s * 0.092, 0.265, 0.262], [0.032, 0.046, 0.012], '#66f0ff', GLOW, [0, s * 0.3, 0]); M.add(can(0.062, 0.062, 0.05, 14), HEAD, [s * 0.292, 0.25, 0], 1, null, TEAM, [0, 0, Math.PI / 2], 0.6); } M.add(ring(0.034, 0.0065, 10, Math.PI), HEAD, [0, 0.196, 0.272], 1, '#66f0ff', GLOW, [0.1, 0, Math.PI]); M.add(can(0.009, 0.009, 0.14, 6), EARS, [0, 0.12, 0], 1, '#aab4cc', RAW, null, 0.8); M.add(ball(8, 6), EARS, [0, 0.21, 0], 0.032, '#ffd84d', GLOW); M.add(dome(Math.PI * 0.42, 18), HEAD, [0, 0.272, -0.01], [0.296, 0.252, 0.285], null, TEAM, null, 0.6); for (let i = 0; i < 3; i++) M.add(ball(12, 5), CHEST, [0, 0.19 - i * 0.075, 0.1], [0.15 - i * 0.012, 0.034, 0.075], null, TRIM, null, 0.5); },
  };
  const made = {}; function kid(n) { if (made[n]) return made[n]; const M = new Mold(), id = n < 0 ? 'robot' : KIDS[n].id; trunk(M, n < 0 ? { skin: hex('#c3cce0'), paw: RAW } : {}); LOOK[id](M); return (made[n] = M.geo()); }

  // ---------- 뼈대 셈 (3×4 행렬: 가로 줄 셋) ----------
  const I34 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  function mul(A, B, o) { for (let r = 0; r < 3; r++) { const a = A[r * 4], b = A[r * 4 + 1], c = A[r * 4 + 2], d = A[r * 4 + 3]; o[r * 4] = a * B[0] + b * B[4] + c * B[8]; o[r * 4 + 1] = a * B[1] + b * B[5] + c * B[9]; o[r * 4 + 2] = a * B[2] + b * B[6] + c * B[10]; o[r * 4 + 3] = a * B[3] + b * B[7] + c * B[11] + d; } return o; }
  // 돌림(요 → 피치 → 롤) + 자리. 요 +면 왼쪽으로, 피치 +면 앞으로 숙임, 롤 +면 왼쪽으로 기움
  function rt(o, x, y, z, yaw, pit, rol) { const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pit), d = Math.sin(pit), e = Math.cos(-rol), f = Math.sin(-rol); o[0] = a * e + b * d * f; o[1] = -a * f + b * d * e; o[2] = b * c; o[3] = x; o[4] = c * f; o[5] = c * e; o[6] = -d; o[7] = y; o[8] = -b * e + a * d * f; o[9] = b * f + a * d * e; o[10] = a * c; o[11] = z; return o; }
  const pt = (M, x, y, z, o) => { o[0] = M[0] * x + M[1] * y + M[2] * z + M[3]; o[1] = M[4] * x + M[5] * y + M[6] * z + M[7]; o[2] = M[8] * x + M[9] * y + M[10] * z + M[11]; return o; };
  // 두 마디(팔·다리): a에서 t까지, 굽는 쪽 pole. 마디의 뼈 둘을 적고 끝 자리를 돌려줌
  const mid = [0, 0, 0], end = [0, 0, 0];
  function limb(a, t, l1, l2, pole, o1, o2) {
    let dx = t[0] - a[0], dy = t[1] - a[1], dz = t[2] - a[2], d = Math.hypot(dx, dy, dz) || 1e-4; const max = (l1 + l2) * 0.998, len = clamp(d, Math.abs(l1 - l2) + 0.02, max); dx /= d; dy /= d; dz /= d; end[0] = a[0] + dx * len; end[1] = a[1] + dy * len; end[2] = a[2] + dz * len;
    const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), hgt = Math.sqrt(Math.max(0, l1 * l1 - x * x)); let k = pole[0] * dx + pole[1] * dy + pole[2] * dz, px = pole[0] - dx * k, py = pole[1] - dy * k, pz = pole[2] - dz * k, pl = Math.hypot(px, py, pz); if (pl < 1e-3) { px = -dy; py = dx; pz = 0; pl = Math.hypot(px, py) || 1; } px /= pl; py /= pl; pz /= pl;
    mid[0] = a[0] + dx * x + px * hgt; mid[1] = a[1] + dy * x + py * hgt; mid[2] = a[2] + dz * x + pz * hgt; bone(a, mid, px, py, pz, o1); bone(mid, end, px, py, pz, o2); return end;
  }
  function bone(a, b, px, py, pz, o) {   // 마디는 아래(-y)로 뻗은 모양. 앞(+z)은 굽는 쪽
    let ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], l = Math.hypot(ux, uy, uz) || 1e-4; ux /= l; uy /= l; uz /= l; let k = px * ux + py * uy + pz * uz, zx = px - ux * k, zy = py - uy * k, zz = pz - uz * k; l = Math.hypot(zx, zy, zz); if (l < 1e-4) { zx = 0; zy = -uz; zz = uy; l = Math.hypot(zy, zz) || 1; } zx /= l; zy /= l; zz /= l;
    const xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx; o[0] = xx; o[1] = ux; o[2] = zx; o[3] = a[0]; o[4] = xy; o[5] = uy; o[6] = zy; o[7] = a[1]; o[8] = xz; o[9] = uz; o[10] = zz; o[11] = a[2];
  }

  // ---------- 몸짓: 숫자 36개 ----------
  //  hip 엉덩이 자리·돌림 · chest 가슴 돌림 · head 고개 돌림 · hl hr 두 손 · fl fr 두 발목 · bat 방망이가 뻗은 쪽 · el 팔꿈치가 굽는 쪽(아래로 얼마나) · eye 눈 크기 · ear 귀 [앞뒤, 벌림] · tail 꼬리 [좌우, 위아래]
  const AT = { hip: 0, turn: 3, chest: 6, head: 9, hl: 12, hr: 15, fl: 18, fr: 21, bat: 24, el: 27, eye: 28, ear: 29, tail: 31, knee: 33, grip: 34, lift: 35 }, SIZE = 36;
  const BASE = { hip: [0, 0.46, 0], turn: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], hl: [0.27, 0.45, 0.05], hr: [-0.27, 0.45, 0.05], fl: [0.105, 0.06, 0], fr: [-0.105, 0.06, 0], bat: [0, 1, 0], el: [1], eye: [1], ear: [0, 0], tail: [0, 0], knee: [0], grip: [0], lift: [0] };
  const P = o => { const a = new Array(SIZE).fill(0); for (const k in AT) { const v = (o && o[k]) || BASE[k]; for (let i = 0; i < v.length; i++) a[AT[k] + i] = v[i]; } return a; };
  const mix = (a, b, k, o = new Array(SIZE)) => { for (let i = 0; i < SIZE; i++) o[i] = a[i] + (b[i] - a[i]) * k; return o; };
  // 칸을 이어서: [[때, 몸짓], …]에서 u 자리의 몸짓
  const run = (K, w) => { let i = 0; while (i < K.length - 2 && w > K[i + 1][0]) i++; const [a, A] = K[i], [b, B] = K[i + 1]; return mix(A, B, ease((w - a) / (b - a))); };
  function mirror(a) { const o = a.slice(), sw = (i, j) => { for (let k = 0; k < 3; k++) { const s = k ? 1 : -1; o[i + k] = a[j + k] * s; o[j + k] = a[i + k] * s; } }; sw(AT.hl, AT.hr); sw(AT.fl, AT.fr); for (const i of [AT.hip, AT.turn, AT.turn + 2, AT.chest, AT.chest + 2, AT.head, AT.head + 2, AT.bat, AT.tail, AT.knee]) o[i] = -a[i]; return o; }

  const SET = P({ turn: [-0.25, 0, 0], hl: [0.05, 0.69, 0.22], hr: [-0.03, 0.68, 0.2], head: [0.2, 0.05, 0] });
  const KNEE = P({ hip: [0, 0.47, 0], turn: [-1.25, -0.06, 0], head: [1.15, 0, 0], hl: [0.04, 0.8, 0.13], hr: [-0.05, 0.78, 0.1], fl: [0.16, 0.42, 0.2], fr: [-0.02, 0.06, -0.03] });
  const REACH = P({ hip: [0, 0.4, 0.14], turn: [-1.15, 0, 0.1], chest: [-0.2, 0, 0], head: [1.25, 0, 0], hl: [0.12, 0.84, 0.5], hr: [-0.12, 0.9, -0.33], fl: [0.06, 0.1, 0.5], fr: [-0.06, 0.06, -0.24], el: [0.3] });
  const LET = P({ hip: [0, 0.4, 0.3], turn: [0.05, 0.1, 0], chest: [0.35, 0.22, -0.12], head: [-0.3, -0.2, 0], hl: [0.24, 0.62, 0.36], hr: [-0.13, 1.06, 0.62], fl: [0.07, 0.06, 0.52], fr: [-0.12, 0.09, -0.16], el: [0.1] });
  const DOWN = P({ hip: [0, 0.39, 0.36], turn: [0.35, 0.3, 0], chest: [0.5, 0.62, 0], head: [-0.6, -0.75, 0], hl: [0.3, 0.6, 0.22], hr: [0.16, 0.34, 0.72], fl: [0.07, 0.06, 0.52], fr: [-0.17, 0.28, -0.05] });
  const wind = [[0, SET], [0.36, KNEE], [0.6, KNEE], [0.8, REACH], [1, LET], [1.35, DOWN], [2, P({ hip: [0, 0.42, 0.3], hl: [0.2, 0.62, 0.5], hr: [-0.2, 0.6, 0.48], fl: [0.14, 0.06, 0.45], fr: [-0.14, 0.06, 0.18], head: [0, -0.05, 0] })]];
  // 방망이: 몸 기준 (+x 투수 쪽 · +z 홈 플레이트 쪽)
  const HOLD = P({ hip: [0, 0.405, 0], turn: [-0.12, 0.1, 0], chest: [-0.42, 0.12, 0], head: [1.5, 0.05, 0], hl: [-0.17, 0.8, 0.13], hr: [-0.21, 0.86, 0.08], fl: [0.22, 0.06, 0.02], fr: [-0.22, 0.06, 0], bat: [-0.3, 0.84, -0.5], grip: [1], el: [0.6] });
  const LOAD = P({ hip: [-0.05, 0.4, 0], turn: [-0.3, 0.1, 0], chest: [-0.62, 0.1, 0], head: [1.85, 0.05, 0], hl: [-0.22, 0.81, 0.1], hr: [-0.26, 0.87, 0.05], fl: [0.2, 0.13, 0.03], fr: [-0.23, 0.06, 0], bat: [-0.4, 0.78, -0.55], grip: [1], el: [0.5] });
  const LAG = P({ hip: [0.02, 0.4, 0], turn: [0.25, 0.1, 0], chest: [-0.35, 0.12, 0], head: [1.35, 0.15, 0], hl: [-0.05, 0.66, 0.27], hr: [-0.11, 0.68, 0.24], fl: [0.29, 0.06, 0.03], fr: [-0.22, 0.06, 0], bat: [-0.93, 0.05, 0.25], grip: [1], el: [0.5] });
  const MEET = P({ hip: [0.06, 0.4, 0.01], turn: [0.62, 0.08, -0.05], chest: [0.12, 0.12, -0.08], head: [0.5, 0.3, 0], hl: [0.1, 0.62, 0.35], hr: [0.04, 0.63, 0.35], fl: [0.29, 0.06, 0.03], fr: [-0.2, 0.08, 0.03], bat: [0.1, -0.03, 1], grip: [1], el: [0.6] });
  const PASS = P({ hip: [0.08, 0.41, 0.01], turn: [0.95, 0.02, -0.06], chest: [0.55, 0.05, -0.1], head: [0.1, 0.05, 0], hl: [0.26, 0.76, 0.2], hr: [0.22, 0.75, 0.25], fl: [0.29, 0.06, 0.03], fr: [-0.17, 0.1, 0.06], bat: [0.86, 0.42, -0.1], grip: [1], el: [0.3] });
  const WRAP = P({ hip: [0.08, 0.42, 0.01], turn: [1.15, 0, -0.06], chest: [0.75, 0.02, -0.06], head: [-0.3, 0.02, 0], hl: [0.25, 0.9, 0.0], hr: [0.24, 0.88, 0.07], fl: [0.29, 0.06, 0.03], fr: [-0.14, 0.11, 0.08], bat: [-0.05, 0.62, -0.78], grip: [1], el: [0.2] });
  const SWING = [[0, LOAD], [0.24, LAG], [0.45, MEET], [0.66, PASS], [1, WRAP]];
  const POSE = {
    stand: (t = 0) => P({ hip: [0, 0.458 + Math.sin(t * 2.2) * 0.006, 0], hl: [0.27, 0.45, 0.06], hr: [-0.27, 0.45, 0.06], tail: [Math.sin(t * 3) * 0.3, 0] }),
    ready: (t = 0) => { const b = Math.sin(t * 3.4) * 0.012; return P({ hip: [0, 0.375 + b, -0.05], turn: [0, 0.3, 0], chest: [0, 0.28, 0], head: [0, -0.45, 0], hl: [0.2, 0.4 + b, 0.27], hr: [-0.18, 0.4 + b, 0.27], fl: [0.19, 0.06, 0.03], fr: [-0.19, 0.06, -0.02], tail: [Math.sin(t * 2) * 0.25, 0.2] }); },
    crouch: (t = 0, k = 0) => P({ hip: [0, 0.23, -0.04], turn: [0, 0.12, 0], chest: [0, 0.12, 0], head: [0, -0.12, 0], hl: [0.1 + k * 0.1, 0.5 + Math.sin(t * 2) * 0.01, 0.34], hr: [-0.2, 0.3, 0.16], fl: [0.19, 0.06, 0.05], fr: [-0.19, 0.06, 0.05], knee: [1] }),
    run: (ph, k = 1) => { const s = Math.sin(ph), c = Math.cos(ph), a = Math.max(0, c), b = Math.max(0, -c); return mix(P({ hip: [0, 0.44, 0], turn: [0, 0.05, 0] }), P({ hip: [0, 0.445 + Math.abs(s) * 0.035, 0], turn: [s * 0.18, 0.2, 0], chest: [-s * 0.3, 0.1, 0], head: [s * 0.12, -0.18, 0], hl: [0.23, 0.6 + s * -0.08, 0.05 - s * 0.24], hr: [-0.23, 0.6 + s * 0.08, 0.05 + s * 0.24], fl: [0.08, 0.075 + a * 0.2, s * 0.3], fr: [-0.08, 0.075 + b * 0.2, -s * 0.3], ear: [-0.35 - Math.abs(s) * 0.2, 0], tail: [s * 0.3, 0.35] }), clamp(k, 0, 1)); },
    slide: () => P({ hip: [0, 0.15, -0.1], turn: [0, -0.95, 0.12], chest: [0, 0.25, 0], head: [0, 0.55, 0], hl: [0.34, 0.6, -0.24], hr: [-0.3, 0.2, -0.36], fl: [0.08, 0.09, 0.36], fr: [-0.12, 0.17, 0.2] }),
    wind: w => run(wind, w),                       // 0 준비 → 0.36~0.6 다리 들기 → 1 손을 떠남 → 2 마무리
    toss: w => run([[0, REACH], [0.5, LET], [1, DOWN]], w),
    grab: (h, side = 0) => { const y = clamp(h, 0.12, 1.5), low = clamp((0.55 - y) / 0.4, 0, 1), up = clamp((y - 0.8) / 0.6, 0, 1); return P({ hip: [0, lerp(0.43, 0.24, low), 0], turn: [0, 0.35 * low, 0], chest: [0, 0.45 * low - 0.15 * up, 0], head: [0, -0.3 * low - 0.4 * up, 0], hl: [0.08 + side * 0.2, y + 0.02, 0.34 - 0.18 * up], hr: [-0.1 + side * 0.1, y - 0.06, 0.32 - 0.16 * up], fl: [0.2, 0.06, 0.06], fr: [-0.18, 0.06, -0.06] }); },
    hold: (t = 0) => { const a = HOLD.slice(), w = Math.sin(t * 2.6); a[AT.hip + 1] += w * 0.008; a[AT.bat] += w * 0.05; a[AT.bat + 2] += Math.cos(t * 2.1) * 0.06; a[AT.tail] = Math.sin(t * 3) * 0.3; return a; },
    load: () => LOAD.slice(),
    swing: (w, loft = 0, to = null) => { const a = run(SWING, w), k = Math.exp(-Math.pow((w - 0.5) / 0.2, 2)); a[AT.bat + 1] += loft * (w - 0.4) * 1.6 * k; a[AT.hl + 1] += loft * (w - 0.42) * 0.3; a[AT.hr + 1] += loft * (w - 0.42) * 0.3; return to ? POSE.meet(a, to, Math.exp(-Math.pow((w - 0.45) / 0.13, 2))) : a; },
    // 방망이의 굵은 데가 공 자리(to)를 지나가게 손과 방망이를 k만큼 돌려놓음
    meet: (a, to, k) => { const hx = (a[AT.hl] + a[AT.hr]) / 2, hy = (a[AT.hl + 1] + a[AT.hr + 1]) / 2, hz = (a[AT.hl + 2] + a[AT.hr + 2]) / 2; let dx = to[0] - hx, dy = to[1] - hy, dz = to[2] - hz; const l = Math.hypot(dx, dy, dz) || 1, more = clamp(l - 0.6, -0.16, 0.2) * k; dx /= l; dy /= l; dz /= l; for (const [i, v] of [[0, dx], [1, dy], [2, dz]]) { a[AT.bat + i] += (v - a[AT.bat + i]) * k; a[AT.hl + i] += v * more; a[AT.hr + i] += v * more; } a[AT.hip + 1] += clamp(to[1] - 0.72, -0.2, 0.1) * 0.35 * k; return a; },
    // 조이콘: 방망이가 손 그대로 (b = 몸 기준으로 뻗은 쪽: x 왼쪽 · y 위 · z 앞)
    live: b => { const yaw = Math.atan2(b[0], Math.max(0.15, b[2] + 0.35)), side = clamp(b[0], -1, 1), flat = 1 - Math.min(1, Math.abs(b[1])); return P({ hip: [side * 0.04, 0.405, 0], turn: [yaw * 0.3 + 0.1, 0.1, 0], chest: [yaw * 0.42 - 0.12, 0.1, 0], head: [clamp(1.35 - yaw * 0.72, 0, 1.8), 0.08, 0], hl: [0.02 + side * 0.2, 0.72 + b[1] * 0.1 - flat * 0.07, 0.24 + Math.max(0, b[2]) * 0.11], hr: [-0.03 + side * 0.2, 0.76 + b[1] * 0.1 - flat * 0.08, 0.21 + Math.max(0, b[2]) * 0.13], fl: [0.23, 0.06, 0.02], fr: [-0.22, 0.06, 0], bat: b, grip: [1], el: [0.5] }); },
    // 조이콘으로 던지기: 오른팔이 손 그대로 (d = 어깨에서 손이 뻗은 쪽)
    arm: (d, k = 0) => { const fwd = clamp(d[2], -1, 1); return P({ hip: [0, 0.45 - 0.05 * Math.abs(fwd), fwd * 0.12], turn: [-0.45 + fwd * 0.4, 0.05 + 0.1 * Math.max(0, fwd), 0], chest: [-0.25 + fwd * 0.45, 0.06 + 0.2 * Math.max(0, fwd), 0], head: [0.6 - fwd * 0.55, -0.05, 0], hl: [0.2, 0.68, 0.3 - fwd * 0.1], hr: [-0.17 + d[0] * 0.37, 0.8 + d[1] * 0.37, fwd * 0.38], fl: [0.12, 0.06 + k * 0.2, 0.22], fr: [-0.12, 0.06, -0.12], el: [0.2] }); },
    cheer: (t, k = 0) => { const j = Math.abs(Math.sin(t * 6 + k)), w = Math.sin(t * 12 + k); return P({ hip: [0, 0.44 + j * 0.05, 0], hl: [0.3 + w * 0.04, 1.02 + j * 0.08, 0.05], hr: [-0.3 + w * 0.04, 1.02 + j * 0.08, 0.05], head: [w * 0.08, -0.2, 0], el: [-0.2], eye: [0.3], ear: [0.1 * j, 0], tail: [w * 0.6, 0.4], lift: [j * 0.16], fl: [0.12, 0.06, 0.02], fr: [-0.12, 0.06, -0.02] }); },
    sad: t => P({ hip: [0, 0.44, 0], chest: [0, 0.2, 0], head: [Math.sin(t * 1.4) * 0.16, 0.24, 0], hl: [0.2, 0.4, 0.14], hr: [-0.2, 0.4, 0.14], ear: [0.5, 0.3], tail: [0, -0.5], eye: [0.55] }),
    wave: t => P({ hip: [0, 0.46, 0], hr: [-0.32 + Math.sin(t * 9) * 0.07, 1.04, 0.05], hl: [0.27, 0.45, 0.06], el: [-0.1], head: [0, -0.06, Math.sin(t * 3) * 0.08], tail: [Math.sin(t * 7) * 0.5, 0.3], eye: [0.9] }),
  };

  // ---------- 셰이더: 야구장 불빛 넷 + 밤하늘빛 테두리 ----------
  const LIGHT = { uKey: u(V3(0.55, 0.62, 0.56).normalize()), uKey2: u(V3(-0.6, 0.55, -0.58).normalize()), uUp: u(V3(0.5, 0.52, 0.72)), uDn: u(V3(0.2, 0.26, 0.24)), uKeyC: u(V3(0.62, 0.6, 0.54)), uKeyC2: u(V3(0.34, 0.36, 0.46)), uRim: u(V3(0.42, 0.5, 0.9)) };
  const VERT = `attribute vec4 aC; attribute vec2 aP; uniform vec4 uB[${BONES * 3}]; uniform vec3 uT1, uT2, uF1, uF2, uPants; uniform float uSide; varying vec3 vN, vW; varying vec4 vC;
void main() {
  int i = int(aP.x + 0.5) * 3; vec4 p = vec4(position, 1.0), a = uB[i], b = uB[i + 1], c = uB[i + 2]; vec3 w = vec3(dot(a, p), dot(b, p), dot(c, p)); float k = aC.a;
  vN = vec3(dot(a.xyz, normal), dot(b.xyz, normal), dot(c.xyz, normal)); vW = w; vec3 q = aC.rgb; float glow = 0.0;
  if (k > 0.5) { if (k < 1.5) q = uT1; else if (k < 2.5) q = uT2; else if (k < 3.5) q = uF1; else if (k < 4.5) q = uF2; else if (k < 5.5) glow = 1.0; else if (k < 6.5) q = uPants; else q = uT2; }
  vC = vec4(q, glow > 0.5 ? -1.0 : aP.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); if (k > 6.5 && abs(k - 7.0 - uSide) > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}`;
  const FRAG = `uniform vec3 uKey, uKey2, uUp, uDn, uKeyC, uKeyC2, uRim; uniform float uFlash, uGhost; varying vec3 vN, vW; varying vec4 vC;
void main() {
  if (vC.a < -0.5) { gl_FragColor = vec4(vC.rgb, 1.0 - uGhost * 0.45); return; } vec3 n = normalize(vN), v = normalize(cameraPosition - vW); float d = dot(n, uKey), e = dot(n, uKey2), f = 1.0 - max(dot(n, v), 0.0);
  vec3 l = mix(uDn, uUp, n.y * 0.5 + 0.5) + uKeyC * (smoothstep(-0.12, 0.42, d) * 0.72 + 0.28 * max(d, 0.0)) + uKeyC2 * smoothstep(-0.05, 0.6, e);
  vec3 c = vC.rgb * l; f *= f; c += uRim * f * f * (0.35 + 0.65 * max(n.y + 0.35, 0.0)) * 0.85; vec3 h = normalize(v + uKey); float s = pow(max(dot(n, h), 0.0), 38.0); c += vec3(1.0, 0.97, 0.9) * s * vC.a * 0.75; c += uFlash * vec3(0.5, 0.45, 0.25); float a = 1.0;
  if (uGhost > 0.0) { float r = f * (0.86 + 0.14 * sin(vW.y * 130.0)); c = mix(c, c * 0.6 + vec3(0.25, 0.7, 1.0) * (0.1 + r), uGhost); a = mix(1.0, 0.16 + 0.6 * r, uGhost); }   // 홀로그램: 가장자리만 또렷
  gl_FragColor = vec4(c, a);
}`;

  const ZERO = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], T1 = I34(), T2 = I34(), A3 = [0, 0, 0], T3 = [0, 0, 0], PO = [0, 0, 0];
  class Body {
    constructor(n, o = {}) {
      this.n = n; this.B = new Float32Array(BONES * 12); this.V = Array.from({ length: BONES * 3 }, () => new THREE.Vector4()); this.root = I34(); this.M = Array.from({ length: BONES }, I34); this.P = P(); this.hands = [[0, 0, 0], [0, 0, 0]]; this.x = this.y = this.h = this.dir = 0; this.blink = Math.random() * 4;
      this.uni = { uB: { value: this.V }, uT1: u(V3(1, 1, 1)), uT2: u(V3(1, 1, 1)), uF1: u(V3(1, 1, 1)), uF2: u(V3(1, 1, 1)), uPants: u(V3(1, 1, 1)), uSide: u(0), uFlash: u(0), uGhost: u(0) }; this.mesh = new THREE.Mesh(kid(n), new THREE.ShaderMaterial({ uniforms: Object.assign({}, LIGHT, this.uni), vertexShader: VERT, fragmentShader: FRAG })); this.mesh.frustumCulled = false; this.set(Object.assign({ side: 0, alt: 0, bat: false, glove: true }, o));
    }
    change(n) { if (n === this.n) return; this.n = n; this.mesh.geometry = kid(n); this.set({}); }
    // 비쳐 보이게 (0 그대로 ~ 1 홀로그램): 다른 것을 다 그린 뒤, 깊이만 먼저 한 번 그리고 색을 입혀서 제 팔다리가 겹쳐 비치지 않게
    ghost(k) { const on = k > 0.01, m = this.mesh.material; this.uni.uGhost.value = on ? k : 0; if (on && !this.pre) { const q = new THREE.ShaderMaterial({ uniforms: m.uniforms, vertexShader: VERT, fragmentShader: FRAG, colorWrite: false, transparent: true }); this.pre = new THREE.Mesh(this.mesh.geometry, q); this.pre.frustumCulled = false; this.pre.renderOrder = 7; this.mesh.add(this.pre); } if (this.pre) { this.pre.visible = on; this.pre.geometry = this.mesh.geometry; } if (m.transparent !== on) { m.transparent = on; m.depthFunc = on ? THREE.EqualDepth : THREE.LessEqualDepth; this.mesh.renderOrder = on ? 8 : 0; } }
    set(o) { Object.assign(this, o); const T = TEAMS[this.side], F = this.n < 0 ? ['#dfe6f5', '#ffffff'] : KIDS[this.n].fur[this.alt ? 1 : 0], put = (k, c) => this.uni[k].value.setRGB ? 0 : this.uni[k].value.set(...hex(c)); put('uT1', T.color); put('uT2', T.trim); put('uPants', T.pants); put('uF1', F[0]); put('uF2', F[1]); this.uni.uSide.value = this.side; return this; }
    place(x, y, h, dir) { this.x = x; this.y = y; this.h = h; this.dir = dir; const s = Math.sin(dir), c = Math.cos(dir), R = this.root; R[0] = -c; R[1] = 0; R[2] = s; R[3] = x; R[4] = 0; R[5] = 1; R[6] = 0; R[7] = h; R[8] = -s; R[9] = 0; R[10] = -c; R[11] = -y; return this; }
    pose(a, t = 0) {
      const M = this.M, R = this.root, big = this.size || 1; let Rt = R; this.P = a; if (big !== 1 || a[AT.lift]) { Rt = this.R2 || (this.R2 = I34()); for (let i = 0; i < 12; i++) Rt[i] = i % 4 === 3 ? R[i] : R[i] * big; Rt[7] += a[AT.lift] * big; }
      // 뼈는 모두 몸 기준으로 셈한 뒤 마지막에 세상 자리로
      const L = this.L || (this.L = Array.from({ length: BONES }, I34)); rt(L[HIP], a[0], a[1], a[2], a[3], a[4], a[5]); mul(L[HIP], rt(T1, 0, CHEST_Y, 0, a[6], a[7], a[8]), L[CHEST]); mul(L[CHEST], rt(T1, 0, NECK_Y - 0.02, 0, a[9], a[10], a[11]), L[HEAD]);
      const blink = (t + this.blink) % 3.7 < 0.13 ? 0.12 : 1, ey = Math.max(0.1, a[AT.eye] * blink), y0 = 0.245; mul(L[HEAD], (T1[0] = 1, T1[1] = T1[2] = T1[3] = T1[4] = 0, T1[5] = ey, T1[6] = 0, T1[7] = y0 * (1 - ey), T1[8] = T1[9] = 0, T1[10] = 1, T1[11] = 0, T1), L[EYES]); mul(L[HEAD], rt(T1, 0, 0.45, -0.02, 0, a[AT.ear], 0), L[EARS]); mul(L[HIP], rt(T1, 0, 0.0, -0.13, a[AT.tail], a[AT.tail + 1] * -0.6, 0), L[TAIL]);
      for (const s of [1, -1]) {   // 1 왼쪽 · -1 오른쪽
        const l = s > 0; pt(L[CHEST], SHOULDER[0] * s, SHOULDER[1], SHOULDER[2], A3); const hi = l ? AT.hl : AT.hr; T3[0] = a[hi]; T3[1] = a[hi + 1]; T3[2] = a[hi + 2]; const down = a[AT.el]; PO[0] = s * 0.55; PO[1] = -0.75 * down; PO[2] = -0.55; const e = limb(A3, T3, ARM[0], ARM[1], PO, L[l ? UAL : UAR], L[l ? FAL : FAR]), H = this.hands[l ? 0 : 1]; H[0] = e[0]; H[1] = e[1]; H[2] = e[2];
        pt(L[HIP], THIGH[0] * s, THIGH[1], THIGH[2], A3); const fi = l ? AT.fl : AT.fr, tw = a[3] * 0.5; T3[0] = a[fi]; T3[1] = a[fi + 1]; T3[2] = a[fi + 2]; PO[0] = Math.sin(tw) + s * (0.12 + a[AT.knee] * 0.8); PO[1] = 0.1; PO[2] = Math.cos(tw); limb(A3, T3, LEG[0], LEG[1], PO, L[l ? THL : THR], L[l ? SHL : SHR]);
      }
      const hl = this.hands[0], hr = this.hands[1]; if (this.bat) { const g = a[AT.grip], ox = g ? (hl[0] + hr[0]) / 2 : hr[0], oy = g ? (hl[1] + hr[1]) / 2 : hr[1], oz = g ? (hl[2] + hr[2]) / 2 : hr[2]; let bx = a[AT.bat], by = a[AT.bat + 1], bz = a[AT.bat + 2], l = Math.hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l; mid[0] = ox - bx; mid[1] = oy - by; mid[2] = oz - bz; A3[0] = ox; A3[1] = oy; A3[2] = oz; bone(A3, mid, 0.3, 0.2, 1, L[BAT]); this.batDir = [bx, by, bz]; this.batAt = [ox, oy, oz]; }
      if (this.glove) { const F = L[FAL], G = L[GLOVE]; for (let i = 0; i < 12; i++) G[i] = F[i]; pt(F, 0, -ARM[1], 0, A3); G[3] = A3[0]; G[7] = A3[1]; G[11] = A3[2]; }
      for (let i = 0; i < BONES; i++) { if ((i === BAT && !this.bat) || (i === GLOVE && !this.glove)) { this.put(i, ZERO); continue; } mul(Rt, L[i], M[i]); this.put(i, M[i]); } this.Rt = Rt; return this;
    }
    put(i, m) { const V = this.V; V[i * 3].set(m[0], m[1], m[2], m[3]); V[i * 3 + 1].set(m[4], m[5], m[6], m[7]); V[i * 3 + 2].set(m[8], m[9], m[10], m[11]); }
    world(p, o = [0, 0, 0]) { return pt(this.Rt || this.root, p[0], p[1], p[2], o); }   // 몸 기준 → three의 자리
    hand(left) { return this.world(this.hands[left ? 0 : 1]); }
    tip(k = 1) { const a = this.batAt, d = this.batDir; return a ? this.world([a[0] + d[0] * BAT_LEN * k, a[1] + d[1] * BAT_LEN * k, a[2] + d[2] * BAT_LEN * k]) : null; }
  }

  const wipe = o => { for (const n in o) { o[n].dispose(); delete o[n]; } }, rough = {};
  BB.kidDetail = k => { if (k === fine) return; fine = k; wipe(PRIM); wipe(made); };
  // 그림자로만 쓸 성긴 몸 (꼭짓점이 셋 중 하나). 뼈 번호는 같음
  BB.kidRough = n => { if (rough[n]) return rough[n]; const was = fine, keep = Object.assign({}, PRIM), had = made[n]; for (const k in PRIM) delete PRIM[k]; delete made[n]; fine = 0.4; rough[n] = kid(n); wipe(PRIM); Object.assign(PRIM, keep); fine = was; if (had) made[n] = had; else delete made[n]; return rough[n]; };
  Object.assign(BB, { POSE, AT, Body, kid, mix, mirror, poseOf: P, LIGHT, BAT_LEN, ease, BONES, FRAG, shape: { Mold, ball, tubeG, cone, box, ring, can, dome, starG, moonG }, m34: { I34, mul, rt, pt } });   // 뒤의 셋은 운동회 소품이 같이 씀
})();
