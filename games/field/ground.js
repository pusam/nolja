/* ============================================================
 * 동물 운동회 — 가을날 숲속 학교 운동장 (하늘 · 흙과 분필 선 · 단풍나무 · 학교 · 천막 · 구경꾼 · 만국기 · 점수판)
 *
 *  코드로만 그림(그림 파일 없음). 안 움직이는 것은 한 덩어리로 모으고, 흔들리는 것은 셰이더가 시간으로 움직임
 *  자리: 운동장 (x 오른쪽, y 먼 쪽, h 높이) → three의 (x, h, -y). 네온 드리프트의 그림 도구(ND.gfx)를 같이 씀
 *  햇빛은 왼쪽 앞에서 → 그림자는 오른쪽 뒤로. 그림자는 물건을 땅에 납작하게 눌러 한 번 더 그린 것 (겹쳐도 안 진해지게 스텐실로 한 번만)
 *
 *  make(간단히)  → { root, tick(초), cheer(쪽 0 · 1 · -1 모두, 세기, 초), board({ title, score, sub }) 점수판, drop() }
 *  OVAL          이어달리기 길: pos(온 거리, 안쪽·바깥쪽 m) → { x, y, dir }
 *  shade(uniforms, 뼈로 옮기는 셰이더 조각) → 납작한 그림자 재질
 * ============================================================ */
(() => {
  'use strict';
  const FD = window.FD = window.FD || {}, THREE = window.THREE, GX = window.ND.gfx, { U, SKY, FONT, hex, rng, V3, u, canvas, texOf, Bag, quads, worldMat } = GX;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, at3 = (x, y, h) => [x, h, -y], TAU = Math.PI * 2;
  const add = (root, g, m, order) => { if (!g) return null; const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; if (order !== undefined) o.renderOrder = order; root.add(o); return o; };
  const SUN = (() => { const v = [-0.44, -0.4, 0.81], l = Math.hypot(...v); return v.map(q => q / l); })(), FALL = [-SUN[0] / SUN[2], -SUN[1] / SUN[2]];   // 해가 있는 쪽 (x, y, h) · 높이 1m가 드리우는 그림자
  const BLUE = '#2f7dff', WHITE = '#fbfaf4';

  // ---------- 이어달리기 길: 곧은 길 둘 + 반원 둘 = 한 바퀴 160m ----------
  const OVAL = { y: -10, R: 12, half: (160 - TAU * 12) / 4, len: 160 };
  OVAL.pos = (s, out = 0) => {   // s 0 = 앞쪽 곧은 길(천막 쪽)의 왼쪽 끝. 시계 방향(위에서 볼 때)으로 오른쪽 → 아래 → 왼쪽
    const { R, half, y } = OVAL, L = half * 2, A = Math.PI * R; s = ((s % 160) + 160) % 160; const r = R + out;
    if (s < L) return { x: -half + s, y: y + r, dir: Math.PI / 2 }; s -= L; if (s < A) { const a = s / R; return { x: half + Math.sin(a) * r, y: y + Math.cos(a) * r, dir: Math.PI / 2 + a }; } s -= A;
    if (s < L) return { x: half - s, y: y - r, dir: Math.PI * 1.5 }; s -= L; const a = s / R; return { x: -half - Math.sin(a) * r, y: y - Math.cos(a) * r, dir: Math.PI * 1.5 + a };
  };

  // ---------- 그림자 ----------
  const SHADE = { uFall: u(new THREE.Vector2(FALL[0], -FALL[1])), uDark: u(new THREE.Vector4(0.2, 0.1, 0.24, 0.36)) };
  const shade = (uniforms, head = '', move = 'vec4 w = modelMatrix * vec4(position, 1.0);') => new THREE.ShaderMaterial({
    uniforms: Object.assign({}, SHADE, uniforms), transparent: true, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `uniform vec2 uFall; ${head} void main() { ${move} float up = max(w.y, 0.0); w.xz += uFall * up; w.y = 0.015; gl_Position = projectionMatrix * viewMatrix * vec4(w.xyz, 1.0); }`, fragmentShader: 'uniform vec4 uDark; void main() { gl_FragColor = uDark; }' });

  // ---------- 하늘: 높고 파란 가을 하늘과 뭉게구름 ----------
  function cloudTex(lite) {   // R 흰 정도 · G 그늘 · 가로로 이어짐 (아래쪽이 지평선)
    const W = lite ? 1024 : 2048, H = W / 4, c = canvas(W, H), g = c.getContext('2d'), r = rng(8), k = W / 2048; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const puff = (x, y, R, a, sh) => { for (const X of [x, x - W, x + W]) { if (X < -R || X > W + R) continue; const f = g.createRadialGradient(X, y, R * 0.15, X, y, R); f.addColorStop(0, `rgba(255,${Math.round(255 * sh)},0,${a})`); f.addColorStop(0.55, `rgba(255,${Math.round(255 * sh)},0,${a * 0.75})`); f.addColorStop(1, `rgba(255,${Math.round(255 * sh)},0,0)`); g.fillStyle = f; g.fillRect(X - R, y - R, R * 2, R * 2); } };
    for (let i = 0; i < 15; i++) { const cx = (i + r() * 0.8) / 15 * W, cy = H * (0.5 + r() * 0.34), w = (60 + r() * 150) * k; for (let q = 0; q < (lite ? 22 : 40); q++) { const t = r() * 2 - 1, up = (1 - t * t) * w * 0.55, x = cx + t * w, y = cy - r() * up, R = (16 + r() * 34) * k * (1.15 - Math.abs(t) * 0.6); puff(x, y, R, 0.55, clamp((cy - y) / Math.max(12, up) * 0.75 + 0.2 + r() * 0.15, 0, 1)); } }
    for (let i = 0; i < 26; i++) { const x = r() * W, y = H * (0.06 + r() * 0.3), n = 8; for (let q = 0; q < n; q++) puff(x + (q - n / 2) * 26 * k, y + Math.sin(q * 0.9 + i) * 4 * k, (12 + r() * 16) * k, 0.1, 1); }
    const t = texOf(c, false, 1); t.wrapS = THREE.RepeatWrapping; return t;
  }
  function sky(root, lite) {
    const tex = cloudTex(lite), o = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 14), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uSkyZ: U.uSkyZ, uSkyM: U.uSkyM, uSkyH: U.uSkyH, uSunC: U.uSunC, uSunD: U.uSunD, uFog: U.uFog, uTime: U.uTime, uTex: u(tex) },
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }',
      fragmentShader: `varying vec3 vD; uniform sampler2D uTex; uniform float uTime;${SKY}
void main() { vec3 d = normalize(vD); float y = max(d.y, 0.0), a = atan(d.x, -d.z) / 6.2831853; vec3 c = skyCol(d); float v = asin(y) / 1.05; vec4 t = texture2D(uTex, vec2(a * 2.0 + 0.5 + uTime * 0.0011, clamp(v, 0.004, 0.996)), -0.5);
  float k = t.r * smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.8, 1.0, v)); vec3 w = mix(vec3(0.76, 0.84, 0.95), vec3(1.0, 1.0, 0.99), clamp(t.g / max(t.r, 0.05) * 1.05, 0.0, 1.0)); gl_FragColor = vec4(mix(c, w, clamp(k * 1.15, 0.0, 0.97)), 1.0); }` }));
    o.renderOrder = -20; o.frustumCulled = false; root.add(o);
  }

  // ---------- 땅: 고운 흙 · 분필 선 · 잔디 ----------
  function ground(root) {
    const g = new THREE.PlaneGeometry(520, 520, 1, 1); g.rotateX(-Math.PI / 2); const h = OVAL.half.toFixed(3);
    const m = new THREE.ShaderMaterial({ uniforms: { uNoise: U.uNoise, uSkyZ: U.uSkyZ, uSkyM: U.uSkyM, uSkyH: U.uSkyH, uSunC: U.uSunC, uSunD: U.uSunD, uFog: U.uFog },
      vertexShader: 'varying vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D uNoise; varying vec3 vW;${SKY}
float bar(float d, float w, float f) { return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0); }
float box(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
void main() {
  vec2 p = vec2(vW.x, -vW.z); vec3 e = vW - cameraPosition; float d = length(e), f = 0.006 + d * 0.0011 / max(0.1, abs(e.y) / d) * 0.5;
  vec3 n = texture2D(uNoise, p * 0.043).rgb, n2 = texture2D(uNoise, p * 0.31).rgb; float fine = texture2D(uNoise, p * 1.7).r;
  float oval = length(vec2(max(abs(p.x) - ${h}, 0.0), p.y + 10.0)), run = box(p - vec2(0.0, 2.0), vec2(47.0, 2.4)), yard = min(box(p - vec2(0.0, -9.5), vec2(36.0, 12.0)) - 7.0, box(p - vec2(0.0, 2.0), vec2(49.0, 4.0)) - 1.5) + (n.g - 0.5) * 1.6 + (n2.g - 0.5) * 0.5;
  vec3 soil = mix(vec3(0.83, 0.66, 0.44), vec3(0.95, 0.8, 0.58), n.r * 0.55 + fine * 0.3 + n2.g * 0.15); float track = max(1.0 - smoothstep(-0.1, 0.25, abs(oval - 12.0) - 2.4), 1.0 - smoothstep(-0.1, 0.25, run)); soil = mix(soil, soil * vec3(0.95, 0.83, 0.73), track * 0.85);
  vec3 grass = mix(vec3(0.38, 0.62, 0.2), vec3(0.62, 0.78, 0.3), n.r * 0.6 + fine * 0.4) * (0.9 + 0.22 * n2.g); grass = mix(grass, vec3(0.93, 0.72, 0.24), smoothstep(0.6, 0.8, n2.b * 0.6 + fine * 0.5) * 0.5 * (1.0 - smoothstep(30.0, 60.0, length(p))));   // 떨어진 은행잎
  vec3 col = mix(soil, grass, smoothstep(-0.18, 0.22, yard));
  float s = 0.06, ln = 0.0, far = step(-10.0, p.y) * step(abs(p.x), ${h}); ln = max(ln, max(bar(oval - 9.6, s, f), max(bar(oval - 12.0, s * 0.8, f), bar(oval - 14.4, s, f)))); float in1 = step(run, 0.03); ln = max(ln, in1 * max(max(bar(p.y + 0.4, s, f), bar(p.y - 4.4, s, f)), bar(p.y - 2.0, s * 0.8, f)));
  float lane = step(-0.4, p.y) * step(p.y, 4.4); ln = max(ln, lane * max(bar(p.x + 40.0, 0.09, f), max(bar(p.x - 40.0, 0.09, f), max(bar(p.x + 23.0, 0.09, f), bar(p.x - 23.0, 0.09, f)))));
  vec2 c = p - vec2(0.0, -10.0); float r = length(c); ln = max(ln, max(bar(r - 5.2, s, f), bar(c.x, s, f) * step(abs(c.y), 1.7)));
  col = mix(col, vec3(0.99, 0.98, 0.95), clamp(ln, 0.0, 1.0) * clamp(0.5 + fine * 0.75, 0.0, 1.0));
  vec3 v = e / d; gl_FragColor = vec4(mix(col, fogCol(v), fogAmt(d) * 0.9), 1.0);
}` });
    return add(root, g, m, -10);
  }

  // ---------- 덩어리 빚기 (빛을 구워 넣은 색) ----------
  const lit = (c, n, k = 1) => { const d = n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2], w = clamp(d * 1.15 + 0.12, 0, 1), up = n[2] * 0.5 + 0.5; return [0, 1, 2].map(i => c[i] * (lerp([0.5, 0.44, 0.46][i], [0.64, 0.7, 0.8][i], up) + [0.52, 0.47, 0.36][i] * w * k)); };
  const mixc = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
  function face(B, a, b, c, d, col, n, k) { const q = lit(col, n, k); B.quad(a, b, c, d, q); }
  function box(B, x0, x1, y0, y1, h0, h1, col, o = {}) {
    const P = (x, y, h) => at3(x, y, h); if (o.no !== 'top') face(B, P(x0, y0, h1), P(x1, y0, h1), P(x1, y1, h1), P(x0, y1, h1), o.top || col, [0, 0, 1]); face(B, P(x0, y0, h0), P(x1, y0, h0), P(x1, y0, h1), P(x0, y0, h1), col, [0, -1, 0]);
    face(B, P(x1, y0, h0), P(x1, y1, h0), P(x1, y1, h1), P(x1, y0, h1), col, [1, 0, 0]); face(B, P(x0, y1, h0), P(x0, y0, h0), P(x0, y0, h1), P(x0, y1, h1), col, [-1, 0, 0]); face(B, P(x1, y1, h0), P(x0, y1, h0), P(x0, y1, h1), P(x1, y1, h1), col, [0, 1, 0]);
  }
  function pole(B, x, y, h0, h1, r, col, n = 6) { for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, m = (a + b) / 2, P = (q, h) => at3(x + Math.cos(q) * r, y + Math.sin(q) * r, h); face(B, P(a, h0), P(b, h0), P(b, h1), P(a, h1), col, [Math.cos(m), Math.sin(m), 0]); } }
  const ICO = {}; const ico = n => { if (ICO[n]) return ICO[n]; const g = new THREE.IcosahedronGeometry(1, n), P = g.attributes.position, at = new Map(), v = [], idx = []; for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map(q => q.toFixed(3)).join(); if (!at.has(k)) { at.set(k, v.length); const l = Math.hypot(P.getX(i), P.getY(i), P.getZ(i)); v.push([P.getX(i) / l, P.getY(i) / l, P.getZ(i) / l]); } idx.push(at.get(k)); } g.dispose(); return (ICO[n] = { v, idx }); };
  // 둥근 덩어리: 자리 (x, y, h), 크기 셋, 색 [그늘, 빛]. bump = 울퉁불퉁
  function blob(B, x, y, h, s, cols, r, bump = 0.12, detail = 1) {
    const I = ico(detail), base = B.p.length / 3, S = typeof s === 'number' ? [s, s, s] : s, [c0, c1] = Array.isArray(cols[0]) ? cols : [cols, cols]; for (const v of I.v) { const k = 1 + (r() - 0.5) * 2 * bump, n = [v[0], -v[2], v[1]], t = clamp((n[2] * 0.5 + 0.5) * 0.75 + (r() - 0.5) * 0.3 + 0.15, 0, 1); B.v([x + v[0] * S[0] * k, h + v[1] * S[2] * k, -y + v[2] * S[1] * k], lit(mixc(c0, c1, t), n), 1); } for (const i of I.idx) B.i.push(base + i);
  }

  // ---------- 나무 ----------
  const LEAF = { ginkgo: ['#e0a41c', '#ffdf55'], maple: ['#c23a22', '#ff8242'], orange: ['#d8671d', '#ffb04a'], green: ['#4d8a34', '#a3cf5a'], pine: ['#2c6b45', '#5fa564'], apple: ['#4f8f38', '#9fce58'] };
  function tree(B, x, y, s, kind, r, lite) {
    const [a, b] = LEAF[kind].map(hex), trunk = hex(kind === 'pine' ? '#7a5238' : '#8a6246'); pole(B, x, y, 0, s * (kind === 'pine' ? 0.7 : 1.35), s * 0.13, trunk, lite ? 4 : 6);
    if (kind === 'pine') { for (let i = 0; i < 3; i++) { const h0 = s * (0.55 + i * 0.75), h1 = h0 + s * 1.25, R = s * (0.95 - i * 0.24), n = lite ? 6 : 9; for (let q = 0; q < n; q++) { const u0 = q / n * TAU, u1 = (q + 1) / n * TAU, m = (u0 + u1) / 2, c = lit(mixc(a, b, 0.3 + i * 0.2 + r() * 0.2), [Math.cos(m) * 0.8, Math.sin(m) * 0.8, 0.55]); B.tri(at3(x + Math.cos(u0) * R, y + Math.sin(u0) * R, h0), at3(x + Math.cos(u1) * R, y + Math.sin(u1) * R, h0), at3(x, y, h1), c); } } return; }
    const n = lite ? 3 : 6; blob(B, x, y, s * 2.25, [s * 1.05, s * 1.05, s * 0.98], [a, b], r, 0.13); for (let i = 1; i < n; i++) { const q = i / (n - 1) * TAU + r(), R = s * 0.72; blob(B, x + Math.cos(q) * R, y + Math.sin(q) * R, s * (1.75 + r() * 0.75), s * (0.55 + r() * 0.25), [a, b], r, 0.15); }
    if (kind === 'apple') for (let i = 0; i < (lite ? 4 : 11); i++) { const q = r() * TAU, k = r(); blob(B, x + Math.cos(q) * s * 1.18, y + Math.sin(q) * s * 1.18, s * (1.5 + k * 1.1), s * 0.12, hex('#ff7a2a'), r, 0, 0); }
  }

  // ---------- 글씨와 무늬를 모은 그림 한 장 (worldMat의 uSign) ----------
  const AT = {};   // 이름 → [왼쪽, 아래, 오른쪽, 위]
  function signs() {
    const S = 1024, c = canvas(S, S), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); g.textAlign = 'center'; g.textBaseline = 'middle'; const put = (name, x, y, w, h, f) => { g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); f(w, h); g.restore(); AT[name] = [(x + 1) / S, 1 - (y + h - 1) / S, (x + w - 1) / S, 1 - (y + 1) / S]; };
    const words = (t, w, h, size, cols, line = '#ffffff', y = 0.54) => { g.font = `900 ${size}px ${FONT}`; const L = [...t].map(k => g.measureText(k).width), sum = L.reduce((a, b) => a + b, 0); let x = (w - sum) / 2; [...t].forEach((k, i) => { g.lineWidth = size * 0.2; g.lineJoin = 'round'; g.strokeStyle = line; g.strokeText(k, x + L[i] / 2, h * y); g.fillStyle = cols[i % cols.length]; g.fillText(k, x + L[i] / 2, h * y); x += L[i]; }); };
    put('title', 0, 0, 1024, 190, (w, h) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#ffe27a'); f.addColorStop(1, '#ffc23d'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.5)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc((i * 137) % w, (i * 61) % h, 5 + i % 4 * 2, 0, 7); g.fill(); } words('제1회 숲속 동물 운동회', w, h, 90, ['#e2452f', '#2f7dff', '#1f9d55', '#e2452f', '#8a4fd0', '#2f7dff', '#f0812a']); g.strokeStyle = '#e2452f'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12); });
    put('blue', 0, 200, 500, 120, (w, h) => { g.fillStyle = '#2f7dff'; g.fillRect(0, 0, w, h); words('청군 이겨라!', w, h, 72, ['#ffffff'], '#1746a8'); });
    put('white', 512, 200, 500, 120, (w, h) => { g.fillStyle = '#fffdf6'; g.fillRect(0, 0, w, h); words('백군 이겨라!', w, h, 72, ['#e2452f'], '#ffe6c9'); });
    put('goal', 0, 330, 500, 130, (w, h) => { g.fillStyle = '#e2452f'; g.fillRect(0, 0, w, h); words('결  승', w, h, 92, ['#ffffff'], '#a5251a'); });
    put('school', 0, 470, 1024, 250, (w, h) => {   // 학교 벽: 창문 두 줄과 현관
      g.fillStyle = '#fff1d6'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3d9ae'; g.fillRect(0, h * 0.5 - 5, w, 10); g.fillRect(0, h - 26, w, 26); for (let j = 0; j < 2; j++) for (let i = 0; i < 12; i++) { const x = 28 + i * 82, y = 26 + j * 116; if (j && i > 4 && i < 7) continue; g.fillStyle = '#c98f5a'; g.fillRect(x - 5, y - 5, 66, 82); const f = g.createLinearGradient(0, y, 0, y + 72); f.addColorStop(0, '#8fd0f5'); f.addColorStop(1, '#d8f1ff'); g.fillStyle = f; g.fillRect(x, y, 56, 72); g.fillStyle = '#fff'; g.fillRect(x + 26, y, 4, 72); g.fillRect(x, y + 32, 56, 4); g.fillStyle = ['#ff9db0', '#ffe27a', '#a7e08a'][(i + j) % 3]; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20, y); g.lineTo(x, y + 40); g.fill(); }
      g.fillStyle = '#b5733f'; g.fillRect(w / 2 - 78, h - 128, 156, 128); g.fillStyle = '#7fc4ea'; g.fillRect(w / 2 - 66, h - 112, 60, 112); g.fillRect(w / 2 + 6, h - 112, 60, 112); });
    put('clock', 512, 330, 130, 130, (w, h) => { g.fillStyle = '#fff1d6'; g.fillRect(0, 0, w, h); g.fillStyle = '#c0492f'; g.beginPath(); g.arc(65, 65, 60, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(65, 65, 50, 0, 7); g.fill(); g.strokeStyle = '#2b2340'; g.lineCap = 'round'; g.lineWidth = 8; g.beginPath(); g.moveTo(65, 65); g.lineTo(65, 28); g.stroke(); g.lineWidth = 9; g.beginPath(); g.moveTo(65, 65); g.lineTo(40, 52); g.stroke(); });
    put('base', 650, 330, 360, 130, (w, h) => { g.fillStyle = '#1f9d55'; g.fillRect(0, 0, w, h); words('본부석', w, h, 86, ['#ffffff'], '#0f6a37'); });
    const F = [['#ff5d5d', 'paw'], ['#ffc531', 'star'], ['#37b46a', 'leaf'], ['#3f8cff', 'cloud'], ['#ff8a3d', 'sun'], ['#b06bf0', 'heart'], ['#25b8c9', 'fish'], ['#ff7fb0', 'dots'], ['#fff7e4', 'carrot'], ['#ffe27a', 'moon'], ['#8fd45a', 'acorn'], ['#fff', 'zig']];
    F.forEach(([bg, k], i) => put('f' + i, i % 6 * 170, 730 + Math.floor(i / 6) * 118, 166, 114, (w, h) => {   // 만국기: 우리끼리 지은 깃발들 (진짜 나라 깃발은 아님)
      g.fillStyle = bg; g.fillRect(0, 0, w, h); const x = w / 2, y = h / 2, dot = (X, Y, R, col) => { g.fillStyle = col; g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill(); }, W = '#fff';
      if (k === 'paw') { g.fillStyle = W; g.beginPath(); g.ellipse(x, y + 14, 23, 18, 0, 0, 7); g.fill(); for (const [a, b] of [[-28, -4], [-10, -22], [10, -22], [28, -4]]) dot(x + a, y + b, 9.5, W); } else if (k === 'star') { g.fillStyle = W; g.beginPath(); for (let q = 0; q < 10; q++) { const R = q % 2 ? 17 : 40, a = -Math.PI / 2 + q * Math.PI / 5; g.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R); } g.fill(); }
      else if (k === 'leaf') { g.fillStyle = '#ffe27a'; g.beginPath(); g.ellipse(x, y, 40, 21, -0.5, 0, 7); g.fill(); g.strokeStyle = '#37b46a'; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 36, y + 20); g.lineTo(x + 34, y - 18); g.stroke(); } else if (k === 'cloud') { for (const [a, b, R] of [[-24, 8, 18], [0, -4, 26], [25, 8, 18]]) dot(x + a, y + b, R, W); } else if (k === 'sun') { dot(x, y, 25, '#fff3b0'); g.strokeStyle = '#fff3b0'; g.lineWidth = 7; for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4; g.beginPath(); g.moveTo(x + Math.cos(a) * 33, y + Math.sin(a) * 33); g.lineTo(x + Math.cos(a) * 46, y + Math.sin(a) * 46); g.stroke(); } }
      else if (k === 'heart') { dot(x - 15, y - 8, 18, W); dot(x + 15, y - 8, 18, W); g.beginPath(); g.moveTo(x - 32, y - 1); g.lineTo(x, y + 36); g.lineTo(x + 32, y - 1); g.fill(); } else if (k === 'fish') { g.fillStyle = '#ffe27a'; g.beginPath(); g.ellipse(x - 6, y, 32, 20, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + 20, y); g.lineTo(x + 48, y - 20); g.lineTo(x + 48, y + 20); g.fill(); dot(x - 20, y - 5, 4.5, '#2b2340'); } else if (k === 'dots') { for (let q = 0; q < 12; q++) dot(22 + q % 4 * 41, 22 + Math.floor(q / 4) * 35, 11, W); }
      else if (k === 'carrot') { g.fillStyle = '#ff8a3d'; g.beginPath(); g.moveTo(x - 38, y + 20); g.lineTo(x + 18, y - 24); g.lineTo(x + 34, y - 2); g.fill(); for (const a of [-0.9, -0.4, 0.1]) { g.strokeStyle = '#37b46a'; g.lineWidth = 8; g.beginPath(); g.moveTo(x + 26, y - 14); g.lineTo(x + 26 + Math.cos(a) * 26, y - 14 + Math.sin(a) * 26); g.stroke(); } } else if (k === 'moon') { dot(x, y, 34, '#6b5bd6'); dot(x + 15, y - 8, 29, '#ffe27a'); } else if (k === 'acorn') { g.fillStyle = '#a8642e'; g.beginPath(); g.ellipse(x, y + 12, 21, 27, 0, 0, 7); g.fill(); g.fillStyle = '#6f3d1c'; g.beginPath(); g.ellipse(x, y - 10, 27, 14, 0, 0, 7); g.fill(); g.fillRect(x - 3, y - 36, 6, 14); }
      else { g.strokeStyle = '#ff5d5d'; g.lineWidth = 15; for (const q of [-26, 14]) { g.beginPath(); for (let i2 = 0; i2 <= 6; i2++) g.lineTo(i2 * w / 6, y + q + (i2 % 2 ? -13 : 13)); g.stroke(); } } }));
    const t = texOf(c, false, 4); U.uSign.value = t; return t;
  }
  const sign = (B, a, b, c, d, name, glow = 1) => B.quad(a, b, c, d, [1, 1, 1], glow, AT[name], 2);
  const board2 = (B, x0, x1, y, h0, h1, name, back = '#c98f5a') => { sign(B, at3(x0, y, h0), at3(x1, y, h0), at3(x1, y, h1), at3(x0, y, h1), name); box(B, x0 - 0.06, x1 + 0.06, y + 0.02, y + 0.12, h0 - 0.06, h1 + 0.06, hex(back)); };

  // ---------- 운동장 둘레에 서 있는 것들 ----------
  function tent(B, x, w, y0, y1, a, b, r) {   // 줄무늬 천막
    const h = 2.35, top = 3.35, ym = (y0 + y1) / 2, n = 6; for (const [X, Y] of [[x - w / 2, y0], [x + w / 2, y0], [x - w / 2, y1], [x + w / 2, y1]]) pole(B, X, Y, 0, h, 0.05, hex('#d5dbe4'), 5);
    for (let i = 0; i < n; i++) { const X0 = x - w / 2 + w * i / n, X1 = X0 + w / n, c = i % 2 ? a : b, P = (X, k) => [lerp(X, x, k ? 0.16 : 0)]; face(B, at3(X0, y0, h), at3(X1, y0, h), at3(P(X1, 1)[0], ym, top), at3(P(X0, 1)[0], ym, top), c, [0, -0.55, 0.83]); face(B, at3(X1, y1, h), at3(X0, y1, h), at3(P(X0, 1)[0], ym, top), at3(P(X1, 1)[0], ym, top), c, [0, 0.55, 0.83]);
      const m = (X0 + X1) / 2, cc = lit(c, [0, -1, 0.1]); B.quad(at3(X0, y0, h - 0.2), at3(X1, y0, h - 0.2), at3(X1, y0, h), at3(X0, y0, h), cc); B.tri(at3(X0, y0, h - 0.2), at3(m, y0, h - 0.42), at3(X1, y0, h - 0.2), cc); }
    for (const s of [-1, 1]) { const c = lit(s > 0 ? a : b, [s, 0, 0.3]); B.tri(at3(x + s * w / 2, y0, h), at3(x + s * w / 2, y1, h), at3(x + s * w * 0.42, ym, top), c); }
    const mat = lit(mixc(hex('#58b9e8'), hex('#ffd35c'), r()), [0, 0, 1]); B.quad(at3(x - w * 0.47, y0 - 0.5, 0.02), at3(x + w * 0.47, y0 - 0.5, 0.02), at3(x + w * 0.47, y1, 0.02), at3(x - w * 0.47, y1, 0.02), mat);
  }
  function props(B, lite) {
    const r = rng(5), blue = [hex('#3f8cff'), hex('#ffffff')], white = [hex('#fff4dd'), hex('#ff9a7a')], green = [hex('#46b673'), hex('#fff7da')];
    for (const [x, c] of [[-26, blue], [-18.4, blue], [-10.8, blue], [10.8, white], [18.4, white], [26, white]]) tent(B, x, 7, 7.4, 11.4, c[0], c[1], r); tent(B, 0, 8.4, 9, 12.8, green[0], green[1], r);
    // 본부석 단상 · 큰 현수막 · 응원 현수막
    box(B, -4, 4, 8.2, 12.6, 0, 0.55, hex('#e9b872'), { top: hex('#ffd99a') }); board2(B, -1.7, 1.7, 9 - 0.03, 2.42, 3.0, 'base', '#1f9d55'); for (const s of [-1, 1]) pole(B, s * 6.6, 13.4, 0, 6.6, 0.11, hex('#f2f4f8')); board2(B, -6.5, 6.5, 13.4, 4.15, 6.5, 'title', '#e2452f');
    board2(B, -21.9, -14.9, 7.28, 2.42, 3.25, 'blue', '#1746a8'); board2(B, 14.9, 21.9, 7.28, 2.42, 3.25, 'white', '#e2a27a');
    // 학교: 벽 · 지붕 · 시계탑
    const X0 = -19, X1 = 19, Y = 27; sign(B, at3(X0, Y, 0), at3(X1, Y, 0), at3(X1, Y, 7.6), at3(X0, Y, 7.6), 'school', 0.98); box(B, X0, X1, Y + 0.05, Y + 9, 0, 7.6, hex('#e8cfa4')); const roof = hex('#d5533a'); face(B, at3(X0 - 0.8, Y - 0.8, 7.5), at3(X1 + 0.8, Y - 0.8, 7.5), at3(X1 - 1.5, Y + 4.5, 10.6), at3(X0 + 1.5, Y + 4.5, 10.6), roof, [0, -0.5, 0.86]); for (const s of [-1, 1]) B.tri(at3(s * (X1 + 0.8), Y - 0.8, 7.5), at3(s * (X1 + 0.8), Y + 9, 7.5), at3(s * (X1 - 1.5), Y + 4.5, 10.6), lit(roof, [s, 0, 0.5]));
    box(B, -2.6, 2.6, Y - 0.5, Y + 4, 7, 12.6, hex('#fff1d6')); sign(B, at3(-1.5, Y - 0.56, 9), at3(1.5, Y - 0.56, 9), at3(1.5, Y - 0.56, 12), at3(-1.5, Y - 0.56, 12), 'clock'); const T = [at3(-3, Y - 0.9, 12.5), at3(3, Y - 0.9, 12.5), at3(3, Y + 4.4, 12.5), at3(-3, Y + 4.4, 12.5)], tip = at3(0, Y + 1.7, 16.2); [[0, 1, [0, -0.7, 0.6]], [1, 2, [0.7, 0, 0.6]], [2, 3, [0, 0.7, 0.6]], [3, 0, [-0.7, 0, 0.6]]].forEach(([a, b, n]) => B.tri(T[a], T[b], tip, lit(roof, n)));
    // 결승 문 (장애물 달리기 · 숟가락 달리기)
    for (const [x, h] of [[40.6, 4.4]]) { for (const y of [-1.1, 5.1]) { pole(B, x, y, 0, h, 0.14, hex('#fff')); for (let i = 0; i < 7; i++) pole(B, x, y, i * 0.62, i * 0.62 + 0.31, 0.15, hex('#e2452f')); } sign(B, at3(x, -1, h - 1.05), at3(x, 5, h - 1.05), at3(x, 5, h), at3(x, -1, h), 'goal'); sign(B, at3(x + 0.02, 5, h - 1.05), at3(x + 0.02, -1, h - 1.05), at3(x + 0.02, -1, h), at3(x + 0.02, 5, h), 'goal'); }
    // 만국기를 매단 기둥
    for (const [x, y, h] of ENDS) pole(B, x, y, 0, h + 0.2, 0.1, hex('#e9edf3'), 5);
    // 풍선 묶음
    const col = ['#ff5d6c', '#ffc531', '#3f8cff', '#37c46f', '#b06bf0', '#ff8a3d'].map(hex); for (const [x, y, h] of [[-6.8, 13.2, 6.7], [6.8, 13.2, 6.7], [40.6, -1.1, 4.6], [40.6, 5.1, 4.6], [-29.6, 7.4, 2.6], [29.6, 7.4, 2.6]]) for (let i = 0; i < 7; i++) { const a = i * 0.9, R = i ? 0.42 : 0; blob(B, x + Math.cos(a) * R, y + Math.sin(a) * R * 0.7, h + 0.3 + (i % 3) * 0.3, [0.27, 0.27, 0.32], [mixc(col[i % 6], [0, 0, 0], 0.12), mixc(col[i % 6], [1, 1, 1], 0.25)], r, 0, 1); }
    // 허들을 넘는 길 옆의 화분과 의자
    for (let i = 0; i < 18; i++) { const x = -42 + i * 4.9; if (Math.abs(x) < 6) continue; box(B, x - 0.45, x + 0.45, 5.9, 6.35, 0, 0.35, hex('#b9683c')); for (let q = 0; q < 3; q++) blob(B, x - 0.28 + q * 0.28, 6.1, 0.5 + (q % 2) * 0.07, 0.17, [hex('#3f8f3e'), hex(['#ff8fc0', '#ffffff', '#ffd23f', '#c78bff'][(i + q) % 4])], r, 0.1, 0); }
  }
  const PEAK = [0, 17, 12.4], ENDS = [[-36, -27, 6.4], [-14, -33, 6.8], [14, -33, 6.8], [36, -27, 6.4], [-47, -8, 6.2], [47, -8, 6.2], [-44, 9, 6], [44, 9, 6]];
  function woods(B, H, lite) {   // B 그림자를 드리우는 나무 · H 먼 산
    const r = rng(17), kinds = ['ginkgo', 'maple', 'orange', 'ginkgo', 'green', 'apple', 'maple', 'pine']; let i = 0; const put = (x, y, s) => tree(B, x, y, s, kinds[(i++ * 5 + Math.floor(r() * 3)) % 8], r, lite);
    for (let k = 0; k < (lite ? 13 : 20); k++) { const x = -60 + 120 * (k + r() * 0.5) / (lite ? 13 : 20); if (Math.abs(x) < 23) continue; put(x, 17 + r() * 9, 1.9 + r() * 1.1); } for (const x of [-26, 26, -22.5, 23]) put(x, 20 + r() * 3, 2.2 + r() * 0.5);
    for (let k = 0; k < (lite ? 14 : 26); k++) { const a = (k + r() * 0.6) / (lite ? 14 : 26) * Math.PI + Math.PI, R = 1 + r() * 0.22; put(Math.cos(a) * 58 * R, -6 + Math.sin(a) * 38 * R, 2 + r() * 1.3); }
    // 먼 산: 단풍 든 봉우리들
    const hill = [['#c9823a', '#f1b85a'], ['#8f9a3e', '#c9c95e'], ['#b5552f', '#e98e4c'], ['#5f8a4a', '#9cbf66']]; for (let k = 0; k < (lite ? 12 : 22); k++) { const a = k / (lite ? 12 : 22) * TAU + r() * 0.2, R = 118 + r() * 60, c = hill[Math.floor(r() * 4)].map(hex), w = 34 + r() * 34; blob(H, Math.cos(a) * R, Math.sin(a) * R, -4, [w, w, 13 + r() * 21], c, r, 0.07, lite ? 1 : 2); }
  }

  // ---------- 구경꾼: 네모 하나에 한 명 ----------
  function crowdTex() {   // R 옷 · G 털 · B 얼굴(어두운 데) · A 모양 — 앉은 모습 · 두 팔 든 모습
    const c = canvas(1024, 256), g = c.getContext('2d'); g.clearRect(0, 0, 1024, 256); const e = (x, y, a, b, col, q = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, a, b, q, 0, 7); g.fill(); }; g.scale(2, 2);
    for (let i = 0; i < 8; i++) { const x = i * 64 + 32, up = i % 2; if (up) { e(x - 23, 62, 6, 17, '#0f0', 0.25); e(x + 23, 62, 6, 17, '#0f0', -0.25); } else { e(x - 21, 98, 7, 15, '#f00', 0.3); e(x + 21, 98, 7, 15, '#f00', -0.3); } e(x, 108, 21, 28, '#f00'); const k = i >> 1; if (k === 0) { e(x - 9, 20, 5, 18, '#0f0', -0.12); e(x + 9, 20, 5, 18, '#0f0', 0.12); } else if (k === 1) { e(x - 18, 34, 9, 9, '#0f0'); e(x + 18, 34, 9, 9, '#0f0'); } else if (k === 2) { for (const s of [-1, 1]) { g.fillStyle = '#0f0'; g.beginPath(); g.moveTo(x + s * 6, 34); g.lineTo(x + s * 21, 18); g.lineTo(x + s * 23, 46); g.fill(); } } else { e(x - 23, 56, 6, 15, '#0f0', 0.2); e(x + 23, 56, 6, 15, '#0f0', -0.2); }
      e(x, 54, 23, 22, '#0f0'); e(x - 8, 52, 3, 4.2, '#00f'); e(x + 8, 52, 3, 4.2, '#00f'); g.strokeStyle = '#00f'; g.lineWidth = 2.6; g.beginPath(); if (up) { g.fillStyle = '#00f'; g.arc(x, 60, 5, 0, Math.PI); g.fill(); } else { g.arc(x, 59, 4.4, 0.2, 2.9); g.stroke(); } }
    const t = texOf(c, false, 2); t.premultiplyAlpha = false; return t;
  }
  function crowd(root, lite) {
    const r = rng(31), P = [], C = [], F = [], D = [], shirts = [['#2f7dff', '#5fa2ff', '#1f5fd8', '#8fc0ff'].map(hex), ['#ffffff', '#fff1dc', '#ffe3d2', '#fff7ea'].map(hex)], guest = ['#ff8fa3', '#ffd05c', '#7fd18a', '#c79bff', '#7fd0ff', '#ffa866'].map(hex), furs = ['#f7f3ff', '#f2a05c', '#a8744f', '#77739c', '#8a7fd0', '#5a76c8', '#a3abbb', '#f0d6a4', '#e8edf6', '#c9925e'].map(hex); let n = 0;
    const one = (x, y, h, side, own) => { const sh = own ? shirts[side][Math.floor(r() * r() * 4)] : guest[Math.floor(r() * 6)], fu = furs[Math.floor(r() * 10)]; P.push(x, h, -y, 0.5 + r() * 0.13); C.push(sh[0], sh[1], sh[2], side); F.push(fu[0], fu[1], fu[2], r() * 6.28); D.push(Math.floor(r() * 8) / 8, r(), 0.94 + r() * 0.1, 0); n++; };
    for (let k = 0; k < 4; k++) { const y = 6.9 + k * 1.05, gap = lite ? 1.5 : 0.82; for (let x = -29 + k * 0.33; x < 29.4; x += gap) { if (Math.abs(x) < 6.4 || r() < 0.12) continue; one(x + (r() - 0.5) * 0.25, y + (r() - 0.5) * 0.2, 0.02 + k * 0.1, x < 0 ? 0 : 1, r() < 0.82); } }
    for (let i = 0; i < (lite ? 5 : 9); i++) one(-3.2 + i * (lite ? 1.6 : 0.8), 11.6, 0.55, i % 2, false);   // 본부석 선생님들
    for (let i = 0; i < (lite ? 26 : 64); i++) { const a = Math.PI + (i + r() * 0.7) / (lite ? 26 : 64) * Math.PI, R = 1 + (i % 2) * 0.045; one(Math.cos(a) * 45 * R, -8 + Math.sin(a) * 24.5 * R, 0, Math.cos(a) < 0 ? 0 : 1, r() < 0.45); }   // 앞쪽 둘레에 앉은 가족들 (이어달리기에서 보임)
    const uni = { uTime: U.uTime, uTex: u(crowdTex()), uCheer: u(new THREE.Vector2(0.25, 0.25)), uFall: SHADE.uFall }, move = `float c = mix(uCheer.x, uCheer.y, aC.a), j = abs(sin(uTime * (3.4 + aD.y * 1.6) + aF.a)); vec3 p = aP.xyz; p.y += j * c * 0.36 + 0.018 * sin(uTime * 1.9 + aF.a);`;
    const o = new THREE.Mesh(quads(n, { aP: P, aC: C, aF: F, aD: D }), new THREE.ShaderMaterial({ uniforms: uni, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aP, aC, aF, aD; uniform float uTime; uniform vec2 uCheer; varying vec2 vQ; varying vec3 vC, vF; varying float vL;
void main() { ${move} vec3 e = normalize(vec3(cameraPosition.x - p.x, 0.0, cameraPosition.z - p.z)), s = vec3(e.z, 0.0, -e.x); p += s * position.x * aP.w * 0.62 + vec3(0.0, 1.0, 0.0) * (position.y + 1.0) * aP.w * 1.04; p += s * sin(uTime * 2.2 + aF.a) * 0.03 * (position.y + 1.0); vQ = vec2(aD.x + (position.x * 0.5 + 0.5) / 8.0, position.y * 0.5 + 0.5); vC = aC.rgb; vF = aF.rgb; vL = aD.z; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'uniform sampler2D uTex; varying vec2 vQ; varying vec3 vC, vF; varying float vL; void main() { vec4 t = texture2D(uTex, vQ, -0.6); if (t.a < 0.5) discard; vec3 c = (vC * t.r + vF * t.g + vec3(0.14, 0.1, 0.18) * t.b) / max(t.r + t.g + t.b, 0.3); gl_FragColor = vec4(c * vL * (0.78 + 0.24 * vQ.y), 1.0); }' })); o.frustumCulled = false; root.add(o); return { uni, n };
  }

  // ---------- 만국기 ----------
  function flags(root, lite) {
    const r = rng(3), P = [], D = [], T = [], L = []; let n = 0; ENDS.forEach(([x, y, h], q) => { const len = Math.hypot(x - PEAK[0], y - PEAK[1]), m = Math.floor(len / (lite ? 1.15 : 0.82)), dx = (x - PEAK[0]) / len, dy = (y - PEAK[1]) / len; for (let i = 1; i < m; i++) { const t = i / m, sag = Math.sin(t * Math.PI) * (2.2 + (q % 3) * 0.4), X = lerp(PEAK[0], x, t), Y = lerp(PEAK[1], y, t), H = lerp(PEAK[2], h, t) - sag, w = AT['f' + (i * 5 + q * 3) % 12]; P.push(X, H, -Y, i * 0.7 + q * 1.9); D.push(dx * 0.31, dy * 0.31, 0.44, 0.7 + r() * 0.6); T.push(w[0], w[1], w[2], w[3]); L.push(0, 0, 0, 0); n++; } });
    const uni = { uTime: U.uTime, uTex: U.uSign, uFall: SHADE.uFall, uDark: SHADE.uDark, uSkyZ: U.uSkyZ, uSkyM: U.uSkyM, uSkyH: U.uSkyH, uSunC: U.uSunC, uSunD: U.uSunD, uFog: U.uFog }, g = quads(n, { aP: P, aD: D, aT: T });
    const move = `float k = 1.0 - (position.y * 0.5 + 0.5), a = uTime * (3.1 * aD.w) + aP.w, w1 = sin(a) * 0.34 + sin(a * 0.53 + 1.7) * 0.3; vec3 p = aP.xyz; p.xz += vec2(aD.x, -aD.y) * position.x; vec2 s = normalize(vec2(aD.y, aD.x)); p.xz += s * (w1 * k * 0.3 + sin(a * 1.6 + position.x * 1.4) * 0.06 * k); p.y -= k * aD.z * (1.0 - 0.18 * w1 * w1); p.y += sin(uTime * 0.9 + aP.w * 0.12) * 0.07;`;
    const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: uni, side: THREE.DoubleSide, vertexShader: `attribute vec4 aP, aD, aT; uniform float uTime; varying vec2 vQ; varying float vL; varying vec4 vF;${SKY} void main() { ${move} vQ = vec2(mix(aT.x, aT.z, position.x * 0.5 + 0.5), mix(aT.y, aT.w, position.y * 0.5 + 0.5)); vL = 0.86 + w1 * 0.24; vec3 e = p - cameraPosition; float d = length(e); vF = vec4(fogCol(e / d), fogAmt(d)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'uniform sampler2D uTex; varying vec2 vQ; varying float vL; varying vec4 vF; void main() { gl_FragColor = vec4(mix(texture2D(uTex, vQ).rgb * vL, vF.rgb, vF.a), 1.0); }' })); o.frustumCulled = false; root.add(o);
    if (!lite) { const s = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: uni, side: THREE.DoubleSide, transparent: true, depthWrite: false, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: `attribute vec4 aP, aD, aT; uniform float uTime; uniform vec2 uFall; void main() { ${move} p.xz += uFall * p.y; p.y = 0.012; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`, fragmentShader: 'uniform vec4 uDark; void main() { gl_FragColor = vec4(uDark.rgb, uDark.a * 0.36); }' })); s.frustumCulled = false; s.renderOrder = 2; root.add(s); }
    // 줄
    const A = []; for (const [x, y, h] of ENDS) { const q = ENDS.findIndex(e => e[0] === x && e[1] === y); for (let i = 0; i < 24; i++) for (const t of [i / 24, (i + 1) / 24]) A.push(...at3(lerp(PEAK[0], x, t), lerp(PEAK[1], y, t), lerp(PEAK[2], h, t) - Math.sin(t * Math.PI) * (2.2 + (q % 3) * 0.4))); } const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); const l = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xffffff })); l.frustumCulled = false; root.add(l); return n;
  }

  // ---------- 점수판 ----------
  function scoreboard(root) {
    const c = canvas(1024, 512), g = c.getContext('2d'), t = texOf(c, false, 4), B = new Bag(), x0 = 9.2, x1 = 15.6, y = 13.6, h0 = 3.9, h1 = 7.1; for (const x of [x0 + 0.6, x1 - 0.6]) pole(B, x, y + 0.2, 0, h0 + 0.2, 0.13, hex('#8a6246')); box(B, x0 - 0.14, x1 + 0.14, y + 0.02, y + 0.3, h0 - 0.14, h1 + 0.14, hex('#8a6246')); add(root, B.geo(), worldMat());
    const q = new THREE.PlaneGeometry(x1 - x0, h1 - h0), o = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ map: t })); o.position.set((x0 + x1) / 2, (h0 + h1) / 2, -y); root.add(o); let last = '';
    return s => {   // { title, score [청, 백], sub, marks [[종목, 이긴 쪽], …] }
      const key = JSON.stringify(s); if (key === last) return; last = key; g.fillStyle = '#1f5a3d'; g.fillRect(0, 0, 1024, 512); g.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 60; i++) g.fillRect((i * 173) % 1024, (i * 97) % 512, 90, 3); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff6d8'; g.font = `800 58px ${FONT}`; g.fillText(s.title || '동물 운동회', 512, 58);
      if (s.score) { [['청군', '#7fb4ff', 256], ['백군', '#ffffff', 768]].forEach(([n, col, x], i) => { g.fillStyle = col; g.font = `900 78px ${FONT}`; g.fillText(n, x, 164); g.font = `900 210px ${FONT}`; g.fillText(String(s.score[i]), x, 318); }); g.fillStyle = '#fff6d8'; g.font = `900 120px ${FONT}`; g.fillText(':', 512, 300); } else { g.font = `900 150px ${FONT}`; g.fillStyle = '#ffe27a'; g.fillText(s.big || '어서 와요!', 512, 260); }
      g.fillStyle = '#d9f0df'; g.font = `700 50px ${FONT}`; g.fillText(s.sub || '', 512, 462); t.needsUpdate = true;
    };
  }

  function make(lite) {
    const root = new THREE.Group(); if (!U.uNoise.value) U.uNoise.value = GX.noiseTex(lite ? 128 : 256); for (const k of ['uWin', 'uWin2', 'uArt', 'uStrip']) if (!U[k].value) { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; U[k].value = t; }
    U.uSkyZ.value.set(0.13, 0.42, 0.88); U.uSkyM.value.set(0.36, 0.67, 0.97); U.uSkyH.value.set(0.82, 0.93, 1); U.uSunD.value.set(...at3(...SUN)); U.uSunC.value.set(0.3, 0.26, 0.14); U.uFog.value = 0.0034;
    signs(); sky(root, lite); ground(root); const B = new Bag(), H = new Bag(); props(B, lite); woods(B, H, lite); const g = B.geo(), wm = worldMat(); add(root, g, wm); add(root, H.geo(), wm); if (!lite) { const s = add(root, g, shade({})); s.renderOrder = 1; } const C = crowd(root, lite); flags(root, lite); const board = scoreboard(root); board({ big: '어서 와요!', sub: '오늘은 운동회 하는 날' });
    const ch = [0.25, 0.25], until = [0, 0], want = [0, 0]; let t = 0;
    return { root, board, crowd: C, tick(dt) { t += dt; U.uTime.value = t % 3600; for (const s of [0, 1]) { const w = until[s] > t ? want[s] : 0.22; ch[s] += (w - ch[s]) * (1 - Math.exp(-dt * (w > ch[s] ? 9 : 1.6))); } C.uni.uCheer.value.set(ch[0], ch[1]); },
      cheer(side, k = 1, sec = 2) { for (const s of side < 0 ? [0, 1] : [side]) { want[s] = Math.max(k, until[s] > t ? want[s] : 0); until[s] = Math.max(until[s], t + sec); } },
      drop() { root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const m = o.material; if (m.map) m.map.dispose(); if (m.uniforms && m.uniforms.uTex && m.uniforms.uTex !== U.uSign && m.uniforms.uTex.value) m.uniforms.uTex.value.dispose(); m.dispose(); } }); if (U.uSign.value) { U.uSign.value.dispose(); U.uSign.value = null; } } };
  }
  Object.assign(FD, { ground: { make, OVAL, SUN, FALL, shade, SHADE, lit, box, pole, blob, face, mixc, at3 } });
})();
