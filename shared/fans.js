// 구경꾼: 관중석에 앉은 동물 친구들. 공이나 달려오는 차를 따라 고개를 돌리고, 신나면 팔을 들고 흔듦 (테니스 · 카트가 같이 씀)
//  한 마리가 네모 하나라 천 마리도 한 번에 그림. 그림 한 장(동물 8가지 × 두 자세)에 옷과 털 색만 바꿔 칠함
//  N.fans.make(seats, { uni 같이 쓸 값, seed, lite 그림을 작게 (텔레비전), look 볼 것이 없을 때 볼 곳, haze 먼 곳 빛깔, fog [바탕, 시작 m, 다 흐려지는 데까지 m, 많아야], light 빛 })
//    seats: [{ x, y, z, team 0 P1 편 (파랑) · 1 P2 편 (분홍) · 0.5 손님, back 뒷줄일수록 1, size }]
//    → { mesh, uni, full, detail(비율 0~1, 매끈한 테두리), tick(dt, 볼 곳 {x, y, z}, [P1 편, P2 편] 신난 만큼 0~1) }
(() => {
'use strict';
const N = window.Nolja = window.Nolja || {};
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hex = s => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const rng = s => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: true }), w, h); return c; }
const TEAM = [['#3688ff', '#6fb0ff', '#2563d8', '#a4ccff'].map(hex), ['#fb729b', '#ff9dba', '#e2487a', '#ffc0d3'].map(hex)];   // P1 파랑 편 · P2 분홍 편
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
const sheets = {};   // 그림은 크기마다 한 장만 (코스를 바꿔도 다시 안 그림)
function make(seats, { uni = {}, seed = 71, lite = false, look = { x: 0, y: 1, z: 0 }, haze = [0.87, 0.83, 0.95], fog = [0.05, 12, 130, 0.57], light = [1, 1, 1] } = {}) {
  const r = rng(seed), S = seats.map(s => {
    const kind = Math.floor(r() * KINDS), own = s.team === 0 || s.team === 1, shirt = own ? TEAM[s.team][Math.floor(r() * r() * 4)] : GUEST[Math.floor(r() * GUEST.length)], k = (s.size || 1) * (0.98 + r() * 0.16);
    return { at: r(), P: [s.x, s.y, s.z, k], C: [...shirt, own ? s.team : 0.5], F: [...FURS[kind][Math.floor(r() * 4)], r() * TAU], D: [kind, r(), 0.9 + r() * 0.12, s.back || 0] };
  });
  S.sort((a, b) => a.at - b.at);   // 섞어 두면 앞에서부터 일부만 그려도 골고루 듬성듬성
  const g = new THREE.InstancedBufferGeometry(), full = S.length; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, key] of [['aP', 'P'], ['aC', 'C'], ['aF', 'F'], ['aD', 'D']]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(S.flatMap(s => s[key])), 4)); g.instanceCount = full;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const s of S) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], s.P[i]); hi[i] = Math.max(hi[i], s.P[i]); }   // 화면 밖이면 안 그리게
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 3);
  const k = lite ? 1 : 2; if (!sheets[k]) { sheets[k] = new THREE.CanvasTexture(fanTex(k)); sheets[k].anisotropy = 4; }
  const v3 = a => new THREE.Vector3(a[0], a[1], a[2]), more = { uTex: sheets[k], uTime: 0, uBall: v3([look.x, look.y, look.z]), uCheer: new THREE.Vector2(0.08, 0.08), uHaze: v3(haze), uLight: v3(light), uFog: new THREE.Vector4(fog[0], fog[1], fog[2], fog[3]) };
  for (const n in more) if (!uni[n]) uni[n] = { value: more[n] };
  // 매끈한 테두리(SOFT)는 투명한 정도를 화면의 투명도에는 안 적음 (적으면 캔버스 뒤의 흰 페이지가 비쳐 테두리가 하얘짐)
  const mat = new THREE.ShaderMaterial({ uniforms: uni, defines: {}, extensions: { derivatives: true }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `attribute vec4 aP, aC, aF, aD; uniform float uTime; uniform vec3 uBall; uniform vec2 uCheer; uniform vec4 uFog; varying vec2 vQ; varying vec3 vC, vF; varying vec4 vK;
void main() {
  float c = abs(aC.a - 0.5) < 0.1 ? 0.7 * max(uCheer.x, uCheer.y) : mix(uCheer.x, uCheer.y, aC.a), up = step(0.24 + 0.6 * aD.y, c), j = abs(sin(uTime * (4.6 + aD.y * 2.2) + aF.a));
  vec3 p = aP.xyz; p.y += j * c * 0.2 * (0.35 + up);
  vec3 e = normalize(vec3(cameraPosition.x - p.x, 0.0, cameraPosition.z - p.z)), s = vec3(e.z, 0.0, -e.x), b = uBall - p - vec3(0.0, 0.7, 0.0); float l = max(length(b), 0.5);
  p += s * (position.x * 0.33 * aP.w + (sin(uTime * (1.1 + aD.y) + aF.a) * 0.016 + sin(uTime * 7.0 + aF.a) * 0.03 * up) * position.y * 2.0); p.y += position.y * 1.32 * aP.w - 0.12;
  vQ = vec2((aD.x * 2.0 + up + 0.5 + position.x * 0.5) / 16.0, 0.5 + position.y * 0.5); vC = aC.rgb; vF = aF.rgb;
  vK = vec4(clamp(dot(b, s) / l, -1.0, 1.0) * 0.0066, clamp(b.y / l, -0.5, 0.8) * 0.014, aD.z * (0.8 + 0.2 * position.y), min(uFog.x + clamp((distance(cameraPosition, p) - uFog.y) / uFog.z, 0.0, 1.0), uFog.w)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D uTex; uniform vec3 uHaze, uLight; varying vec2 vQ; varying vec3 vC, vF; varying vec4 vK;
vec3 dye(vec3 t) { float w = min(t.r, min(t.g, t.b)); t -= w; return (vC * t.r + vF * t.g + vec3(0.2, 0.15, 0.3) * t.b + vec3(1.0, 0.98, 0.95) * w) / max(t.r + t.g + t.b + w, 0.2); }
void main() { vec4 t = texture2D(uTex, vQ);
#ifdef SOFT
  float a = clamp((t.a - 0.5) / max(fwidth(t.a), 0.001) + 0.5, 0.0, 1.0); if (a < 0.03) discard;
#else
  float a = 1.0; if (t.a < 0.5) discard;
#endif
  vec4 f = texture2D(uTex, vQ - vec2(vK.x, 0.5 + vK.y)); vec3 c = mix(dye(t.rgb), dye(f.rgb), smoothstep(0.3, 0.7, f.a)); gl_FragColor = vec4(mix(c * vK.z * uLight, uHaze, vK.w), a); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.name = '구경꾼'; mesh.matrixAutoUpdate = false; let time = 0;
  return { mesh, uni, full,
    detail(part, soft) { g.instanceCount = Math.max(1, Math.round(full * part)); if (!!mat.defines.SOFT !== !!soft) { if (soft) mat.defines.SOFT = 1; else delete mat.defines.SOFT; mat.alphaToCoverage = !!soft; mat.needsUpdate = true; } },
    tick(dt, at, cheer) {
      time += dt; uni.uTime.value = time % 3600; const ease = q => 1 - Math.exp(-dt * q), b = uni.uBall.value, to = at || look, c = uni.uCheer.value; b.x += (to.x - b.x) * ease(9); b.y += (to.y - b.y) * ease(9); b.z += (to.z - b.z) * ease(9);
      c.x += (cheer[0] - c.x) * ease(cheer[0] > c.x ? 9 : 2.2); c.y += (cheer[1] - c.y) * ease(cheer[1] > c.y ? 9 : 2.2);
    } };
}
N.fans = { make, TEAM };
})();
