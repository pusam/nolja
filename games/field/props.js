/* ============================================================
 * 동물 운동회 — 소품 (허들 · 콩주머니와 박 · 줄 · 숟가락 · 바통 · 우승컵) 과 색종이 · 만화 효과
 *
 *  Rig(뿌리, 칸 수, 빚기)   여러 물건을 한 덩어리로. 칸마다 자리(3×4 행렬)를 셰이더에 넘겨 움직임 → 그리기 한 번 + 그림자 한 번
 *      .at(칸, x, y, h, 요, 피치, 롤, 크기) · .hide(칸) · .tint(번호, 색) · .on(보이나)
 *  Cord(뿌리, 마디, 굵기, [색, 색])   꼰 줄. .set([[x, y, h], …])
 *  Paper(뿌리, 몇 장)   색종이: 뿌린 때와 빠르기만 적어 두면 셰이더가 떨어뜨림. .burst(x, y, h, 몇 장, 세기)
 *  Pops(뿌리, 몇 개)    별 · 땀방울 · 음표 · 먼지 구름 … 카메라를 보는 작은 그림. .add(이름, x, y, h, {…})
 *  자리는 모두 운동장 (x 오른쪽, y 먼 쪽, h 높이). 물건의 앞(+z)은 요 0일 때 앞쪽(카메라 쪽, -y)
 * ============================================================ */
(() => {
  'use strict';
  const FD = window.FD = window.FD || {}, BB = window.BB, THREE = window.THREE, GX = window.ND.gfx, { U, u, V3, hex, canvas, texOf, FONT, quads } = GX, { shade } = FD.ground, { Mold, ball, tubeG, cone, box, ring, can, dome, starG } = BB.shape, { I34, rt } = BB.m34;
  const TEAM = 1, TRIM = 2, FUR = 3, PALE = 4, GLOW = 5, RAW = 0, PI = Math.PI, TAU = PI * 2, DYN = THREE.DynamicDrawUsage, rnd = (a, b) => a + Math.random() * (b - a);

  // ---------- 움직이는 물건 한 덩어리 ----------
  const boneMove = 'int i = int(aP.x + 0.5) * 3; vec4 p = vec4(position, 1.0); vec4 w = vec4(dot(uB[i], p), dot(uB[i + 1], p), dot(uB[i + 2], p), 1.0);', boneHead = n => `attribute vec2 aP; uniform vec4 uB[${n * 3}];`;
  const rigVert = n => `attribute vec4 aC; attribute vec2 aP; uniform vec4 uB[${n * 3}]; uniform vec3 uTint[4]; varying vec3 vN, vW; varying vec4 vC;
void main() {
  int i = int(aP.x + 0.5) * 3; vec4 p = vec4(position, 1.0), a = uB[i], b = uB[i + 1], c = uB[i + 2]; vec3 w = vec3(dot(a, p), dot(b, p), dot(c, p)); vN = vec3(dot(a.xyz, normal), dot(b.xyz, normal), dot(c.xyz, normal)); vW = w;
  vec3 q = aC.rgb; float k = aC.a, g = aP.y; if (k > 4.5) g = -1.0; else if (k > 0.5) q = uTint[int(k - 0.5)]; vC = vec4(q, g); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
  const rigFrag = BB.FRAG.replace('normalize(vN)', 'normalize(gl_FrontFacing ? vN : -vN)'), T = I34();
  class Rig {
    constructor(root, n, make, shadow = true) {
      const M = new Mold(); make(M); const g = M.geo(), V = this.V = Array.from({ length: n * 3 }, () => new THREE.Vector4(0, 0, 0, 0)); this.n = n; this.tints = [0, 1, 2, 3].map(() => V3(1, 1, 1));
      const uB = { value: V }; this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: Object.assign({ uB, uTint: { value: this.tints }, uFlash: u(0), uGhost: u(0) }, BB.LIGHT), vertexShader: rigVert(n), fragmentShader: rigFrag })); this.mesh.frustumCulled = false; root.add(this.mesh);
      if (shadow) { this.dark = new THREE.Mesh(g, shade({ uB }, boneHead(n), boneMove)); this.dark.frustumCulled = false; this.dark.renderOrder = 1; root.add(this.dark); }
    }
    put(i, m, s = 1) { const V = this.V, k = i * 3, a = typeof s === 'number', x = a ? s : s[0], y = a ? s : s[1], z = a ? s : s[2]; V[k].set(m[0] * x, m[1] * y, m[2] * z, m[3]); V[k + 1].set(m[4] * x, m[5] * y, m[6] * z, m[7]); V[k + 2].set(m[8] * x, m[9] * y, m[10] * z, m[11]); }
    at(i, x, y, h, yaw = 0, pit = 0, rol = 0, s = 1) { this.put(i, rt(T, x, h, -y, yaw, pit, rol), s); }
    hide(i) { for (let k = i * 3; k < i * 3 + 3; k++) this.V[k].set(0, 0, 0, 0); }
    tint(k, c) { this.tints[k].set(...(typeof c === 'string' ? hex(c) : c)); }
    on(v) { this.mesh.visible = v; if (this.dark) this.dark.visible = v; }
    drop() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); if (this.dark) this.dark.material.dispose(); }
  }

  // ---------- 꼰 줄 ----------
  class Cord {
    constructor(root, n, r, cols, twist = 5) {
      const S = 6, W = S + 1, V = (n + 1) * W, g = new THREE.BufferGeometry(), I = [], uv = new Float32Array(V * 2); this.n = n; this.S = S; this.r = r; this.P = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(DYN); this.N = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(DYN);
      for (let i = 0; i <= n; i++) for (let j = 0; j <= S; j++) { uv[(i * W + j) * 2] = i / n; uv[(i * W + j) * 2 + 1] = j / S; if (i < n && j < S) { const a = i * W + j; I.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); } }
      g.setAttribute('position', this.P); g.setAttribute('normal', this.N); g.setAttribute('aU', new THREE.BufferAttribute(uv, 2)); g.setIndex(I); this.len = u(1); const c = cols.map(q => V3(...hex(q)));
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: Object.assign({ uA: u(c[0]), uC: u(c[1]), uLen: this.len, uTw: u(twist) }, BB.LIGHT), vertexShader: 'attribute vec2 aU; varying vec2 vU; varying vec3 vN; void main() { vU = aU; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 uA, uC, uKey, uUp, uDn, uKeyC; uniform float uLen, uTw; varying vec2 vU; varying vec3 vN; void main() { vec3 n = normalize(vN); float d = dot(n, uKey), s = fract(vU.x * uLen * uTw + vU.y), e = abs(s - 0.5) * 2.0; vec3 q = mix(uA, uC, smoothstep(0.42, 0.58, e)) * (0.82 + 0.18 * smoothstep(0.0, 0.2, abs(e - 0.5))); vec3 l = mix(uDn, uUp, n.y * 0.5 + 0.5) + uKeyC * (smoothstep(-0.12, 0.42, d) * 0.72 + 0.28 * max(d, 0.0)); gl_FragColor = vec4(q * l, 1.0); }' }));
      this.dark = new THREE.Mesh(g, shade({})); this.dark.renderOrder = 1; for (const m of [this.mesh, this.dark]) { m.frustumCulled = false; root.add(m); }
    }
    set(pts) {
      const { n, S, r } = this, P = this.P.array, N = this.N.array; let k = 0, len = 0; for (let i = 0; i <= n; i++) {
        const c = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)]; if (i) len += Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]); let tx = b[0] - a[0], ty = b[2] - a[2], tz = a[1] - b[1], l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        let sx = -tz, sz = tx; l = Math.hypot(sx, sz); if (l < 0.05) { sx = 0; sz = 1; l = 1; } sx /= l; sz /= l; const ux = -sz * ty, uy = sz * tx - sx * tz, uz = sx * ty;   // 옆 = 줄 × 위, 위 = 옆 × 줄
        for (let j = 0; j <= S; j++, k += 3) { const q = j / S * TAU, co = Math.cos(q), si = Math.sin(q), x = sx * co + ux * si, y = uy * si, z = sz * co + uz * si; N[k] = x; N[k + 1] = y; N[k + 2] = z; P[k] = c[0] + x * r; P[k + 1] = c[2] + y * r; P[k + 2] = -c[1] + z * r; }
      }
      this.len.value = len; this.P.needsUpdate = this.N.needsUpdate = true;
    }
    on(v) { this.mesh.visible = this.dark.visible = v; }
    drop() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.dark.material.dispose(); }
  }

  // ---------- 색종이 ----------
  const GAY = ['#ff5d6c', '#ffc531', '#3f8cff', '#37c46f', '#b06bf0', '#ff8a3d', '#ffffff', '#ff9fd0'].map(hex);
  class Paper {
    constructor(root, max) {
      const g = quads(max, { aP: null, aD: null, aC: null }); this.max = max; this.i = 0; this.A = ['aP', 'aD', 'aC'].map(k => { const a = g.attributes[k]; a.setUsage(DYN); return a; }); const P = this.A[0].array; for (let i = 3; i < P.length; i += 4) P[i] = -999;
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: U.uTime }, vertexShader: `attribute vec4 aP, aD, aC; uniform float uTime; varying vec3 vC;
void main() {
  float t = uTime - aP.w; if (t < 0.0 || t > 8.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; } float q = aC.a, k = 2.1, e = (1.0 - exp(-k * t)) / k; vec3 p = aP.xyz + aD.xyz * e; p.y -= (1.15 + fract(q * 3.7) * 0.5) * (t - e); p.xz += vec2(sin(t * 2.3 + q), cos(t * 1.9 + q * 1.7)) * 0.17 * min(1.0, t);
  float y0 = 0.03 + fract(q) * 0.02, a = t * (4.0 + 4.0 * fract(q * 7.1)) + q; bool down = p.y < y0; if (down) { p.y = y0; a = 0.0; } vec3 s = vec3(cos(q), 0.0, sin(q)), v = vec3(-sin(q), 0.0, cos(q)) * cos(a) + vec3(0.0, 1.0, 0.0) * sin(a); float z = aD.w * (1.0 - smoothstep(6.8, 8.0, t));
  p += (s * position.x + v * position.y * 0.62) * z; vC = aC.rgb * (0.82 + 0.24 * abs(cos(a - 0.6))); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`, fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }' })); this.mesh.frustumCulled = false; root.add(this.mesh);
    }
    put(x, y, h, vx, vy, vh, size, c) { const o = this.i * 16, [P, D, C] = this.A, q = Math.random() * 40; for (let k = o; k < o + 16; k += 4) { P.array[k] = x; P.array[k + 1] = h; P.array[k + 2] = -y; P.array[k + 3] = U.uTime.value; D.array[k] = vx; D.array[k + 1] = vh; D.array[k + 2] = -vy; D.array[k + 3] = size; C.array[k] = c[0]; C.array[k + 1] = c[1]; C.array[k + 2] = c[2]; C.array[k + 3] = q; } this.i = (this.i + 1) % this.max; this.dirty = true; }
    burst(x, y, h, n, sp = 5, o = {}) { const cols = o.cols || GAY, w = o.wide === undefined ? 1 : o.wide; for (let i = 0; i < n; i++) { const a = Math.random() * TAU, z = rnd(-0.2, 1), s = Math.sqrt(1 - z * z) * w, v = sp * rnd(0.35, 1); this.put(x + Math.cos(a) * 0.2, y + Math.sin(a) * 0.2, h, Math.cos(a) * s * v, Math.sin(a) * s * v, z * v + (o.up || 0), rnd(0.05, 0.09) * (o.size || 1), cols[Math.floor(Math.random() * cols.length)]); } }
    rain(x0, x1, y0, y1, h, n) { for (let i = 0; i < n; i++) this.put(rnd(x0, x1), rnd(y0, y1), h + rnd(0, 1.5), rnd(-0.4, 0.4), rnd(-0.4, 0.4), 0, rnd(0.06, 0.1), GAY[Math.floor(Math.random() * GAY.length)]); }
    tick() { if (this.dirty) { this.dirty = false; for (const a of this.A) a.needsUpdate = true; } }
    clear() { const P = this.A[0].array; for (let i = 3; i < P.length; i += 4) P[i] = -999; this.dirty = true; }
    drop() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
  }

  // ---------- 만화 효과: 별 · 땀방울 · 음표 · 먼지 … ----------
  const CELL = { puff: 0, star: 1, ring: 2, heart: 3, drop: 4, note: 5, spark: 6, lines: 7 };
  function popTex() {
    const c = canvas(512, 256), g = c.getContext('2d'), at = (i, f) => { g.save(); g.translate(i % 4 * 128 + 64, Math.floor(i / 4) * 128 + 64); f(); g.restore(); }; g.lineJoin = g.lineCap = 'round';
    at(0, () => { for (const [x, y, r] of [[-22, 8, 26], [20, 10, 27], [0, -12, 32], [2, 18, 26]]) { const f = g.createRadialGradient(x, y, r * 0.3, x, y, r); f.addColorStop(0, 'rgba(255,255,255,.95)'); f.addColorStop(0.75, 'rgba(255,255,255,.8)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(-60, -60, 120, 120); } });
    const path = (n, R, r, rot = -PI / 2) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * PI / n, q = i % 2 ? r : R; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
    at(1, () => { path(5, 48, 22); g.strokeStyle = '#fff'; g.lineWidth = 12; g.stroke(); g.fillStyle = '#fff'; g.fill(); }); at(2, () => { g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 48, 0, 7); g.stroke(); });
    at(3, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, 44); g.bezierCurveTo(-70, -4, -44, -58, 0, -22); g.bezierCurveTo(44, -58, 70, -4, 0, 44); g.fill(); }); at(4, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -50); g.bezierCurveTo(14, -18, 32, 2, 32, 20); g.arc(0, 20, 32, 0, PI); g.bezierCurveTo(-32, 2, -14, -18, 0, -50); g.fill(); g.fillStyle = 'rgba(255,255,255,.4)'; });
    at(5, () => { g.fillStyle = g.strokeStyle = '#fff'; g.beginPath(); g.ellipse(-14, 32, 20, 15, -0.4, 0, 7); g.fill(); g.lineWidth = 9; g.beginPath(); g.moveTo(3, 28); g.lineTo(3, -44); g.quadraticCurveTo(14, -22, 32, -18); g.stroke(); }); at(6, () => { path(4, 54, 12, 0); g.fillStyle = '#fff'; g.fill(); }); at(7, () => { g.strokeStyle = '#fff'; g.lineWidth = 9; for (let i = 0; i < 8; i++) { const a = i * PI / 4 + 0.2; g.beginPath(); g.moveTo(Math.cos(a) * 26, Math.sin(a) * 26); g.lineTo(Math.cos(a) * 52, Math.sin(a) * 52); g.stroke(); } });
    return texOf(c, false, 1);
  }
  class Pops {
    constructor(root, max) {
      const g = quads(max, { aP: null, aC: null, aR: null }); this.max = max; this.L = []; this.A = ['aP', 'aC', 'aR'].map(k => { const a = g.attributes[k]; a.setUsage(DYN); return a; }); g.setDrawRange(0, 0);
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTex: u(popTex()) }, vertexShader: 'attribute vec4 aP, aC, aR; varying vec4 vC; varying vec2 vQ; void main() { vec4 a = viewMatrix * vec4(aP.xyz, 1.0); float c = cos(aR.x), s = sin(aR.x); vec2 q = position.xy; a.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aP.w; a.z += 0.12; float i = floor(aR.y + 0.5), x = mod(i, 4.0), y = 1.0 - floor(i / 4.0); vQ = (vec2(x, y) + q * 0.5 + 0.5) / vec2(4.0, 2.0); vC = aC; gl_Position = projectionMatrix * a; }',
        fragmentShader: 'uniform sampler2D uTex; varying vec4 vC; varying vec2 vQ; void main() { vec4 t = texture2D(uTex, vQ); gl_FragColor = vec4(vC.rgb, t.a * vC.a); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; root.add(this.mesh);
    }
    // o { vx, vy, vh 빠르기 · g 떨어짐 · ttl 몇 초 · size · grow 커지는 빠르기 · c 색 · a 진하기 · rot · spin · drag }
    add(name, x, y, h, o = {}) { if (this.L.length >= this.max) this.L.shift(); this.L.push({ k: CELL[name] || 0, x, y, h, vx: o.vx || 0, vy: o.vy || 0, vh: o.vh || 0, g: o.g || 0, t: 0, ttl: o.ttl || 0.6, size: o.size || 0.15, grow: o.grow || 0, c: o.c || [1, 1, 1], a: o.a === undefined ? 1 : o.a, rot: o.rot || 0, spin: o.spin || 0, drag: o.drag || 0 }); }
    tick(dt) {
      const L = this.L, [P, C, R] = this.A.map(a => a.array); let n = 0; for (let i = L.length - 1; i >= 0; i--) { const q = L[i]; q.t += dt; if (q.t >= q.ttl) { L.splice(i, 1); continue; } const k = Math.exp(-q.drag * dt); q.vx *= k; q.vy *= k; q.vh = q.vh * k - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.h = Math.max(0.05, q.h + q.vh * dt); q.rot += q.spin * dt; }
      for (const q of L) { const f = q.t / q.ttl, s = (q.size + q.grow * q.t) * Math.min(1, q.t / 0.07 + 0.3), a = q.a * Math.min(1, (1 - f) * 2.6), o = n++ * 16; for (let k = o; k < o + 16; k += 4) { P[k] = q.x; P[k + 1] = q.h; P[k + 2] = -q.y; P[k + 3] = s; C[k] = q.c[0]; C[k + 1] = q.c[1]; C[k + 2] = q.c[2]; C[k + 3] = a; R[k] = q.rot; R[k + 1] = q.k; } }
      this.mesh.geometry.setDrawRange(0, n * 6); this.mesh.visible = n > 0; if (n) for (const a of this.A) { a.updateRange.offset = 0; a.updateRange.count = n * 16; a.needsUpdate = true; }
    }
    clear() { this.L.length = 0; }
    drop() { this.mesh.geometry.dispose(); this.mesh.material.uniforms.uTex.value.dispose(); this.mesh.material.dispose(); }
  }

  // ---------- 물건 빚기 ----------
  const WOOD = '#d9a05b', RED = '#e2452f', SNOW = '#ffffff';
  function hurdle(M, i) {   // 앞(+z) = 달리는 쪽. 바닥 가운데가 자리
    for (const s of [-1, 1]) { M.add(box(), i, [s * 0.8, 0.24, 0], [0.055, 0.48, 0.055], '#f2f4f8'); M.add(box(), i, [s * 0.8, 0.03, -0.17], [0.06, 0.06, 0.42], '#c9d2e0'); } for (let k = 0; k < 7; k++) M.add(box(), i, [(k - 3) * 0.25, 0.46, 0], [0.252, 0.15, 0.045], k % 2 ? SNOW : RED, RAW, null, 0.3);
  }
  const tape = (M, i, w) => { for (let k = 0; k < 12; k++) M.add(box(), i, [(k - 5.5) * w / 12, 0, 0], [w / 12, 0.1, 0.012], k % 2 ? SNOW : RED); };
  function bean(M, i, c) { M.add(ball(10, 7), i, [0, 0, 0], [0.125, 0.105, 0.125], c); M.add(ring(0.122, 0.012, 14), i, [0, 0, 0], [1, 1, 1], SNOW, RAW, [PI / 2, 0, 0]); M.add(ring(0.112, 0.01, 14), i, [0, 0, 0], [1, 0.9, 1], SNOW, RAW, null); }
  const GR = 0.66;
  function gourdHalf(M, i, s, A = TEAM, B = TRIM) {   // 매단 곳이 자리. s -1 왼쪽 반 · 1 오른쪽 반. A B 두 색의 번호
    const c = [0, -GR, 0], z = -s * PI / 2; M.add(dome(PI / 2, 26), i, c, GR, null, A, [0, 0, z], 0.25); M.add(dome(PI / 2, 20), i, c, GR * 0.95, '#ffd760', GLOW, [0, 0, z]); for (const a of [-0.62, 0, 0.62]) M.add(ring(GR + 0.004, 0.022, 26, PI), i, [0, -GR + Math.sin(a) * GR * 0.98, 0], [Math.cos(a), Math.cos(a), 1], null, B, [PI / 2, 0, s > 0 ? -PI / 2 : PI / 2], 0.2);
    M.add(ring(GR, 0.028, 26, PI), i, c, 1, null, B, [0, PI / 2, PI / 2], 0.2); M.add(starG(), i, [s * 0.3, -GR + 0.02, GR * 0.87], [0.13, 0.13, 0.06], null, B, [0, s * 0.42, 0], 0.4); M.add(starG(), i, [s * 0.3, -GR + 0.02, -GR * 0.87], [0.13, 0.13, 0.06], null, B, [0, PI - s * 0.42, 0], 0.4);
  }
  const FRAME = 6.9, SWING = 2.76;   // 박을 매단 가로대의 높이 · 가로대에서 박 가운데까지
  function gourdFrame(M, i) { for (const s of [-1, 1]) { M.add(can(0.09, 0.12, FRAME + 0.3, 8), i, [s * 2.55, FRAME / 2 + 0.15, 0], 1, '#7bb661', RAW, null, 0.3); for (let k = 1; k < 7; k++) M.add(ring(0.112, 0.02, 10), i, [s * 2.55, k, 0], 1, '#5d9a49', RAW, [PI / 2, 0, 0]); M.add(ball(10, 8), i, [s * 2.55, FRAME + 0.42, 0], 0.19, null, TEAM, null, 0.6); } M.add(can(0.07, 0.07, 5.4, 8), i, [0, FRAME, 0], 1, '#7bb661', RAW, [0, 0, PI / 2], 0.3); for (let k = 0; k < 9; k++) M.add(cone(0.12, 0.26, 3), i, [(k - 4) * 0.56, FRAME - 0.2, 0], [1, 1, 0.2], k % 2 ? null : SNOW, k % 2 ? TEAM : RAW, [PI, 0, 0]); }
  function spoonShape(M, i, k = 1) {   // 그릇 가운데가 자리. 손잡이는 뒤(-z)로
    M.add(dome(PI / 2, 26), i, [0, 0, 0], [0.34 * k, 0.17 * k, 0.4 * k], '#e3ab63', RAW, [PI, 0, 0], 0.5); M.add(dome(PI / 2, 22), i, [0, 0.004, 0], [0.32 * k, 0.15 * k, 0.38 * k], '#c98d46', RAW, [PI, 0, 0], 0.3); M.add(ring(1, 0.05, 40), i, [0, 0, 0], [0.335 * k, 0.395 * k, 0.4 * k], '#f0c07c', RAW, [PI / 2, 0, 0], 0.6);
    for (let q = 0; q < 6; q++) M.add(tubeG(0.05, 0.2, 9), i, [0, (0.02 + q * q * 0.008) * k, (-0.46 - q * 0.2) * k], [(1 + q * 0.09) * k, k, k * 0.62], '#e3ab63', RAW, [PI / 2 + q * 0.075, 0, 0], 0.5); M.add(ring(0.062, 0.018, 14), i, [0, 0.045 * k, -0.78 * k], [k, k * 0.75, k], null, TEAM, null, 0.4); M.add(ring(0.063, 0.018, 14), i, [0, 0.055 * k, -0.84 * k], [k, k * 0.75, k], null, TRIM, null, 0.4);
  }
  function starBall(M, i, r) { M.add(ball(20, 14), i, [0, 0, 0], r, '#ffd23f', RAW, null, 1); for (let k = 0; k < 6; k++) { const d = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][k], e = [[0, PI / 2, 0], [0, -PI / 2, 0], [-PI / 2, 0, 0], [PI / 2, 0, 0], [0, 0, 0], [0, PI, 0]][k]; M.add(starG(), i, d.map(v => v * r * 0.93), [r * 0.36, r * 0.36, r * 0.29], RED, RAW, e, 0.7); } }
  const batonShape = (M, i, A = TEAM, B = TRIM) => { M.add(can(0.042, 0.042, 0.4, 10), i, [0, 0, 0], 1, null, A, [PI / 2, 0, 0], 0.7); for (const s of [-1, 1]) M.add(can(0.0435, 0.0435, 0.06, 10), i, [0, 0, s * 0.16], 1, null, B, [PI / 2, 0, 0], 0.7); };
  function cup(M, i) { M.add(can(0.2, 0.24, 0.09, 18), i, [0, 0.045, 0], 1, '#7a4a2a', RAW, null, 0.4); M.add(can(0.05, 0.12, 0.2, 14), i, [0, 0.18, 0], 1, '#ffc93d', RAW, null, 1); M.add(dome(PI / 2, 24), i, [0, 0.58, 0], [0.25, 0.32, 0.25], '#ffd24a', RAW, [PI, 0, 0], 1); M.add(ring(0.25, 0.024, 26), i, [0, 0.58, 0], 1, '#ffe38a', RAW, [PI / 2, 0, 0], 1); for (const s of [-1, 1]) M.add(ring(0.12, 0.024, 16, PI * 1.25), i, [s * 0.26, 0.46, 0], [1, 1.15, 1], '#ffd24a', RAW, [0, 0, s > 0 ? -PI * 0.62 : PI * 0.37], 1); M.add(starG(), i, [0, 0.45, 0.235], [0.09, 0.09, 0.07], '#ffffff', RAW, [-0.2, 0, 0], 1); }
  function flagShape(M, i) { M.add(can(0.022, 0.022, 1.7, 8), i, [0, 0.85, 0], 1, '#e9edf3', RAW, null, 0.5); M.add(ball(8, 6), i, [0, 1.72, 0], 0.05, '#ffd24a', RAW, null, 1); M.add(box(), i, [0.42, 1.38, 0], [0.8, 0.54, 0.018], null, TEAM); M.add(box(), i, [0.42, 1.38, 0], [0.8, 0.1, 0.024], null, TRIM); M.add(starG(), i, [0.42, 1.38, 0.006], [0.16, 0.16, 0.06], null, TRIM); }

  // 박이 터지면 내려오는 축하 글
  function banner(root, words, bg, fg) {
    const c = canvas(256, 768), g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 256, 768); g.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 46; i++) { g.beginPath(); g.arc((i * 71) % 256, (i * 113) % 768, 4 + i % 4 * 2, 0, 7); g.fill(); } g.strokeStyle = fg; g.lineWidth = 12; g.strokeRect(10, 10, 236, 748); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 132px ${FONT}`; [...words].forEach((k, i) => { const y = 768 * (i + 0.5) / words.length + 4; g.lineJoin = 'round'; g.lineWidth = 22; g.strokeStyle = '#ffffff'; g.strokeText(k, 128, y); g.fillStyle = fg; g.fillText(k, 128, y); });
    const q = new THREE.PlaneGeometry(0.86, 2.58, 1, 8); q.translate(0, -1.29, 0); const m = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ map: texOf(c, false, 4), side: THREE.DoubleSide })); m.visible = false; root.add(m); return m;
  }
  Object.assign(FD, { props: { Rig, Cord, Paper, Pops, banner, hurdle, tape, bean, gourdHalf, gourdFrame, spoonShape, starBall, batonShape, cup, flagShape, GR, FRAME, SWING, GAY, K: { TEAM, TRIM, FUR, PALE, GLOW, RAW } } });
})();
